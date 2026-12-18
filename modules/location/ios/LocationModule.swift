import CoreLocation
import CoreMotion
import Sveltynx
import UIKit

final class LocationModule: NativeModule {
	private var watches: [Int: Watch] = [:]
	// Watch registration, callbacks, removal and teardown all run on the main thread.
	private var destroyed = false
	private var motions: [Int: CMMotionActivityManager] = [:]

	override func define() {
		asyncFunction("getPermissions") { _ in Self.permission(CLLocationManager()) }
		asyncFunction("requestPermissions") { _ in await Asking().permission() }
		asyncFunction("getBackgroundPermissions") { _ in Self.permission(CLLocationManager(), background: true) }
		asyncFunction("requestBackgroundPermissions") { _ in await Asking().permission(background: true) }
		asyncFunction("getMotionPermissions") { _ in Self.motionPermission() }
		asyncFunction("requestMotionPermissions") { _ in await Self.requestMotionPermission() }
		asyncFunction("status") { _ in
			// On the main thread iOS complains that it can be slow.
			["locationServicesEnabled": CLLocationManager.locationServicesEnabled(), "backgroundModeEnabled": LocationTasks.hasBackgroundMode]
		}
		asyncFunction("startUpdates") { args in
			try Self.needPosition()
			let (name, options) = (try args.string(0), try args.options(1).plain)
			await MainActor.run { LocationTasks.start(name, type: "location", options: options) }
			return nil
		}
		asyncFunction("stopUpdates") { args in try await Self.stop(try args.string(0), "location") }
		asyncFunction("hasStarted") { args in Tasks.find(try args.string(0))?.type == (try args.string(1)) }
		asyncFunction("startGeofencing") { args in
			try Self.needPosition()
			let name = try args.string(0)
			let regions = try args.options(1).list("regions").plain.map { region in
				var values = region as? [String: Any] ?? [:]
				// Each region keeps its name, so the task can tell them apart.
				if values["identifier"] as? String == nil { values["identifier"] = UUID().uuidString }
				return values
			}
			await MainActor.run { LocationTasks.start(name, type: "geofencing", options: ["regions": regions]) }
			return nil
		}
		asyncFunction("stopGeofencing") { args in try await Self.stop(try args.string(0), "geofencing") }
		asyncFunction("current") { args in
			try Self.needPosition()
			let accuracy = try args.options(0).intOrNil("accuracy")
			return Self.export(try await Asking().position(Self.accuracy(accuracy)))
		}
		asyncFunction("lastKnown") { args in
			try Self.needPermission()
			let options = try args.options(0)
			let maxAge = try options.doubleOrNil("maxAge") ?? .infinity
			let accuracy = try options.doubleOrNil("requiredAccuracy") ?? .infinity
			guard let last = await MainActor.run(body: { CLLocationManager().location }),
				-last.timestamp.timeIntervalSinceNow * 1000 <= maxAge, last.horizontalAccuracy <= accuracy
			else { return nil }
			return Self.export(last)
		}
		asyncFunction("watch") { [weak self] args in
			if try args.string(1) == "motion" {
				let id = try args.int(0)
				try Self.needMotion()
				await MainActor.run { [weak self] in self?.watchMotion(id) }
				return nil
			}
			let (id, isHeading, options) = (try args.int(0), try args.string(1) == "heading", try args.options(2))
			if isHeading {
				guard CLLocationManager.headingAvailable() else {
					throw ModuleError("ERR_HEADING_UNAVAILABLE", "The phone has no compass")
				}
			} else {
				try Self.needPosition()
			}
			let accuracy = isHeading ? kCLLocationAccuracyBestForNavigation : Self.accuracy(try options.intOrNil("accuracy"))
			let distance = try options.doubleOrNil("distanceInterval") ?? kCLDistanceFilterNone
			await MainActor.run { [weak self] in
				self?.watches[id] = Watch(isHeading, accuracy, distance) { event, data in
					self?.emit(event, data.merging(["id": id]) { $1 })
				}
			}
			return nil
		}
		function("unwatch") { [weak self] args in
			let id = try args.int(0)
			self?.watches.removeValue(forKey: id)?.stop()
			self?.motions.removeValue(forKey: id)?.stopActivityUpdates()
			return nil
		}
		asyncFunction("geocode") { args in
			let address = try args.string(0)
			let found = try await Self.places { try await CLGeocoder().geocodeAddressString(address) }
			return found.compactMap(\.location).map {
				[
					"latitude": $0.coordinate.latitude,
					"longitude": $0.coordinate.longitude,
					"altitude": $0.altitude,
					"accuracy": $0.horizontalAccuracy,
				]
			}
		}
		asyncFunction("reverseGeocode") { args in
			let place = CLLocation(latitude: try args.double(0), longitude: try args.double(1))
			return try await Self.places { try await CLGeocoder().reverseGeocodeLocation(place) }.map(Self.describe)
		}
	}

	override func onDestroy() {
		destroyed = true
		watches.values.forEach { $0.stop() }
		watches = [:]
		motions.values.forEach { $0.stopActivityUpdates() }
		motions = [:]
	}

	private static let motionDenied =
		"Motion activity access has been denied. The user can give it in Settings > Privacy > Motion & Fitness"

	private static func needMotion() throws {
		guard CMMotionActivityManager.isActivityAvailable() else {
			throw ModuleError(
				"ERR_MOTION_ACTIVITY_UNAVAILABLE", "Motion activity is not available on this device, nor in the simulator")
		}
		let status = CMMotionActivityManager.authorizationStatus()
		if status == .denied || status == .restricted {
			throw ModuleError("ERR_MOTION_ACTIVITY_UNAUTHORIZED", motionDenied)
		}
	}

	/// iOS asks the user for the permission here, if nobody did.
	@MainActor private func watchMotion(_ id: Int) {
		guard !destroyed else { return }
		motions.removeValue(forKey: id)?.stopActivityUpdates()
		let manager = CMMotionActivityManager()
		motions[id] = manager
		manager.startActivityUpdates(to: .main) { [weak self, weak manager] activity in
			guard let self, let manager, self.motions[id] === manager else { return }
			guard let activity else {
				let status = CMMotionActivityManager.authorizationStatus()
				// Without an activity but with the permission, the next one comes later.
				if status == .denied || status == .restricted {
					self.motions.removeValue(forKey: id)?.stopActivityUpdates()
					self.emit("error", ["id": id, "reason": Self.motionDenied])
				}
				return
			}
			func state(_ detected: Bool) -> [String: Any] {
				["detected": detected, "confidence": detected ? activity.confidence.rawValue : 0]
			}
			let activities = [
				"automotive": state(activity.automotive), "cycling": state(activity.cycling),
				"running": state(activity.running), "walking": state(activity.walking),
				"stationary": state(activity.stationary), "unknown": state(activity.unknown),
			]
			let data: [String: Any] = [
				"activities": activities, "timestamp": activity.startDate.timeIntervalSince1970 * 1000,
			]
			self.emit("motion", ["id": id, "data": data])
		}
	}

	fileprivate static func permission(_ manager: CLLocationManager, background: Bool = false, requested: Bool = false) -> [String: Any] {
		let status: String
		let scope: String
		switch manager.authorizationStatus {
		case .authorizedAlways: (status, scope) = ("granted", "always")
		case .authorizedWhenInUse:
			(status, scope) = (background ? (requested ? "denied" : "undetermined") : "granted", "whenInUse")
		case .notDetermined: (status, scope) = ("undetermined", "none")
		default: (status, scope) = ("denied", "none")
		}
		let accuracy = manager.accuracyAuthorization == .fullAccuracy ? "full" : "reduced"
		return permissionResponse(status).merging(["ios": ["scope": scope, "accuracy": accuracy]]) { $1 }
	}

	private static func motionPermission() -> [String: Any] {
		switch CMMotionActivityManager.authorizationStatus() {
		case .authorized: return permissionResponse("granted")
		case .denied, .restricted: return permissionResponse("denied")
		default: return permissionResponse("undetermined")
		}
	}

	private static func requestMotionPermission() async -> [String: Any] {
		guard CMMotionActivityManager.isActivityAvailable(),
			CMMotionActivityManager.authorizationStatus() == .notDetermined else { return motionPermission() }
		let manager = CMMotionActivityManager()
		await withCheckedContinuation { continuation in
			manager.queryActivityStarting(from: Date(timeIntervalSinceNow: -1), to: Date(), to: .main) { _, _ in
				withExtendedLifetime(manager) { continuation.resume() }
			}
		}
		return motionPermission()
	}

	private static func stop(_ name: String, _ type: String) async throws -> Any? {
		guard let task = Tasks.find(name) else { return nil }
		guard task.type == type else { throw ModuleError("ERR_TASK_TYPE", "The task \(name) is not a \(type) task") }
		await MainActor.run { Tasks.unregister(name) }
		return nil
	}

	/// Starts the tasks that follow the phone, also when iOS launched the app for a place.
	override class func onLaunch() { LocationTasks.launch() }

	private static func needPermission() throws {
		if permission(CLLocationManager())["granted"] as? Bool == true { return }
		throw ModuleError("ERR_LOCATION_UNAUTHORIZED", "Not authorized to use location services")
	}

	/// With the location off in the settings, iOS also says that the app has no permission.
	private static func needPosition() throws {
		guard CLLocationManager.locationServicesEnabled() else {
			throw ModuleError(
				"ERR_LOCATION_SETTINGS_UNSATISFIED", "Location request failed due to unsatisfied device settings")
		}
		try needPermission()
	}

	/// The numbers of `LocationAccuracy` in `types.ts`.
	static func accuracy(_ number: Int?) -> CLLocationAccuracy {
		switch number {
		case 1: return kCLLocationAccuracyThreeKilometers
		case 2: return kCLLocationAccuracyKilometer
		case 4: return kCLLocationAccuracyNearestTenMeters
		case 5: return kCLLocationAccuracyBest
		case 6: return kCLLocationAccuracyBestForNavigation
		default: return kCLLocationAccuracyHundredMeters
		}
	}

	static func export(_ location: CLLocation) -> [String: Any] {
		// Below 0 is how iOS says that it does not know.
		let known = { (value: Double, sign: Double) -> Double? in sign < 0 ? nil : value }
		return [
			"coords": [
				"latitude": location.coordinate.latitude,
				"longitude": location.coordinate.longitude,
				"altitude": known(location.altitude, location.verticalAccuracy),
				"accuracy": known(location.horizontalAccuracy, location.horizontalAccuracy),
				"altitudeAccuracy": known(location.verticalAccuracy, location.verticalAccuracy),
				"heading": known(location.course, location.course),
				"speed": known(location.speed, location.speed),
			] as [String: Double?],
			"timestamp": location.timestamp.timeIntervalSince1970 * 1000,
			"mocked": location.sourceInformation?.isSimulatedBySoftware ?? false,
		]
	}

	private static func places(_ ask: () async throws -> [CLPlacemark]) async throws -> [CLPlacemark] {
		do {
			return try await ask()
		} catch let error as CLError where [.geocodeFoundNoResult, .geocodeFoundPartialResult].contains(error.code) {
			return []
		} catch {
			throw ModuleError("ERR_GEOCODE", "Apple's geocoder did not answer: \(error.localizedDescription)")
		}
	}

	private static func describe(_ place: CLPlacemark) -> [String: Any?] {
		[
			"city": place.locality,
			"district": place.subLocality,
			"streetNumber": place.subThoroughfare,
			"street": place.thoroughfare,
			"region": place.administrativeArea,
			"subregion": place.subAdministrativeArea,
			"country": place.country,
			"postalCode": place.postalCode,
			"name": place.name,
			"isoCountryCode": place.isoCountryCode,
			"timezone": place.timeZone?.identifier,
			"formattedAddress": nil,
		]
	}
}

/// One question to iOS, and its answer. It lives until it has it.
@MainActor
private final class Asking: NSObject, CLLocationManagerDelegate {
	private let manager = CLLocationManager()
	private var found: CheckedContinuation<CLLocation, Error>?
	private var decided: CheckedContinuation<Void, Never>?
	private var initialAuthorization: CLAuthorizationStatus = .notDetermined

	func permission(background: Bool = false) async -> [String: Any] {
		initialAuthorization = manager.authorizationStatus
		let upgrading = background && initialAuthorization == .authorizedWhenInUse
		let shouldAsk = initialAuthorization == .notDetermined || upgrading
		if shouldAsk {
			await withCheckedContinuation { waiting in
				decided = waiting
				manager.delegate = self
				if background { manager.requestAlwaysAuthorization() }
				else { manager.requestWhenInUseAuthorization() }
				if upgrading {
					// Allow Once and a declined upgrade may leave authorization unchanged.
					Task { @MainActor [weak self] in
						try? await Task.sleep(nanoseconds: 1_500_000_000)
						while UIApplication.shared.applicationState == .inactive, self?.decided != nil {
							try? await Task.sleep(nanoseconds: 250_000_000)
						}
						self?.finishPermission()
					}
				}
			}
		}
		return LocationModule.permission(manager, background: background, requested: shouldAsk)
	}

	private func finishPermission() {
		decided?.resume()
		decided = nil
	}

	func position(_ accuracy: CLLocationAccuracy) async throws -> CLLocation {
		try await withCheckedThrowingContinuation { waiting in
			found = waiting
			manager.delegate = self
			manager.desiredAccuracy = accuracy
			manager.requestLocation()
		}
	}

	// iOS calls these on the thread that made the manager, which is the main one.

	nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
		// It also comes once right away, before the user said anything.
		let status = manager.authorizationStatus
		Task { @MainActor in
			if status != .notDetermined && status != initialAuthorization { finishPermission() }
		}
	}

	nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
		guard let location = locations.last else { return }
		Task { @MainActor in
			found?.resume(returning: location)
			found = nil
		}
	}

	nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
		let failure = ModuleError(
			"ERR_CURRENT_LOCATION_IS_UNAVAILABLE", "Cannot obtain current location: \(error.localizedDescription)")
		Task { @MainActor in
			found?.resume(throwing: failure)
			found = nil
		}
	}
}

/// What `watchPositionAsync` and `watchHeadingAsync` started. It is made on the main thread.
private final class Watch: NSObject, CLLocationManagerDelegate {
	private let manager = CLLocationManager()
	private let tell: (String, [String: Any]) -> Void

	init(
		_ isHeading: Bool, _ accuracy: CLLocationAccuracy, _ distance: CLLocationDistance,
		_ tell: @escaping (String, [String: Any]) -> Void
	) {
		self.tell = tell
		super.init()
		manager.delegate = self
		manager.desiredAccuracy = accuracy
		manager.distanceFilter = distance
		if isHeading { manager.startUpdatingHeading() } else { manager.startUpdatingLocation() }
	}

	func stop() {
		manager.stopUpdatingLocation()
		manager.stopUpdatingHeading()
	}

	func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
		if let location = locations.last { tell("position", ["data": LocationModule.export(location)]) }
	}

	func locationManager(_ manager: CLLocationManager, didUpdateHeading heading: CLHeading) {
		// Android's numbers: 3 is good, and 0 is not known.
		let accuracy: Int
		switch heading.headingAccuracy {
		case 0...20: accuracy = 3
		case 20...35: accuracy = 2
		case 35...50: accuracy = 1
		default: accuracy = 0
		}
		tell(
			"heading",
			[
				"data": [
					"trueHeading": heading.trueHeading, "magHeading": heading.magneticHeading, "accuracy": accuracy,
				] as [String: Any]
			])
	}

	func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
		switch (error as? CLError)?.code {
		// It keeps looking.
		case .locationUnknown: return
		// What iOS says to an app that went to the background. It goes on when the app is back.
		case .denied where manager.authorizationStatus == .authorizedWhenInUse: return
		default: tell("error", ["reason": error.localizedDescription])
		}
	}
}
