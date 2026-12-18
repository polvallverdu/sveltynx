import CoreLocation
import Sveltynx
import UIKit

/// The tasks of `startLocationUpdatesAsync` and `startGeofencingAsync`. iOS keeps sending positions
/// while the app is in the background, and launches it again for a region or a significant change
/// after it ended. After the user swiped the app away only those two launch it.
@MainActor final class LocationTasks: NSObject, CLLocationManagerDelegate, TaskConsumer {
	private static var shared: LocationTasks?
	private let manager = CLLocationManager()
	/// Positions wait here while a task runs, and go together to the next one.
	private var waiting: [String: [CLLocation]] = [:]
	private var busy: Set<String> = []
	private var lastRun: [String: Date] = [:]

	nonisolated static var hasBackgroundMode: Bool {
		(Bundle.main.object(forInfoDictionaryKey: "UIBackgroundModes") as? [String])?.contains("location") == true
	}

	private override init() {
		super.init()
		manager.delegate = self
	}

	private static var current: LocationTasks {
		if let shared { return shared }
		let fresh = LocationTasks()
		shared = fresh
		return fresh
	}

	/// iOS launched the app, maybe for a place: the manager has to be there to hear of it.
	static func launch() {
		Tasks.consumers["location"] = LocationTasks.self
		Tasks.consumers["geofencing"] = LocationTasks.self
		guard Tasks.all.contains(where: { $0.type == "location" || $0.type == "geofencing" }) else { return }
		current.update()
	}

	static func start(_ name: String, type: String, options: [String: Any]) {
		if let old = Tasks.find(name) { stop(old) }
		Tasks.register(name, type: type, options: options)
		current.update()
	}

	static func stop(_ task: RegisteredTask) {
		guard let shared else { return }
		if task.type == "geofencing" {
			for region in shared.manager.monitoredRegions where region.identifier.hasPrefix(prefix(task.name)) {
				shared.manager.stopMonitoring(for: region)
			}
		}
		shared.update()
	}

	private static func prefix(_ task: String) -> String { "\(task)\u{1}" }

	/// Asks iOS for what the registered tasks need, and no more.
	private func update() {
		let following = Tasks.of(type: "location")
		if let first = following.first {
			let options = Options.from(first.options)
			manager.desiredAccuracy = following.map { LocationModule.accuracy(try? Options.from($0.options).intOrNil("accuracy")) }.min()
				?? kCLLocationAccuracyHundredMeters
			manager.distanceFilter = (try? options.doubleOrNil("distanceInterval")) ?? kCLDistanceFilterNone
			if Self.hasBackgroundMode {
				manager.allowsBackgroundLocationUpdates = true
				manager.showsBackgroundLocationIndicator = (try? options.boolOrNil("showsBackgroundLocationIndicator")) ?? false
			}
			manager.pausesLocationUpdatesAutomatically = (try? options.boolOrNil("pausesUpdatesAutomatically")) ?? false
			manager.activityType = CLActivityType(rawValue: (try? options.intOrNil("activityType")) ?? 1) ?? .other
			manager.startUpdatingLocation()
			// The only one that launches the app again after it ended.
			manager.startMonitoringSignificantLocationChanges()
		} else {
			manager.stopUpdatingLocation()
			manager.stopMonitoringSignificantLocationChanges()
		}
		for task in Tasks.of(type: "geofencing") {
			for region in Self.regions(task) {
				guard let latitude = region["latitude"] as? Double, let longitude = region["longitude"] as? Double,
					let radius = region["radius"] as? Double, let identifier = region["identifier"] as? String
				else { continue }
				let watched = CLCircularRegion(
					center: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
					radius: min(radius, manager.maximumRegionMonitoringDistance),
					identifier: Self.prefix(task.name) + identifier)
				watched.notifyOnEntry = region["notifyOnEnter"] as? Bool ?? true
				watched.notifyOnExit = region["notifyOnExit"] as? Bool ?? true
				if !manager.monitoredRegions.contains(where: { $0.identifier == watched.identifier }) {
					manager.startMonitoring(for: watched)
				}
			}
		}
	}

	private static func regions(_ task: RegisteredTask) -> [[String: Any]] {
		task.options["regions"] as? [[String: Any]] ?? []
	}

	nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
		Task { @MainActor in
			for task in Tasks.of(type: "location") {
				self.waiting[task.name, default: []] += locations
				self.send(task)
			}
		}
	}

	/// One task at a time for each name, with all the positions that came meanwhile.
	private func send(_ task: RegisteredTask) {
		guard !busy.contains(task.name), let locations = waiting[task.name], !locations.isEmpty else { return }
		let options = Options.from(task.options)
		// `deferredUpdatesInterval` holds positions back, to wake the app less often.
		let interval = ((try? options.doubleOrNil("deferredUpdatesInterval")) ?? 0) / 1000
		let distance = (try? options.doubleOrNil("deferredUpdatesDistance")) ?? 0
		if let last = lastRun[task.name], Date().timeIntervalSince(last) < interval,
			let first = locations.first, let newest = locations.last, newest.distance(from: first) < max(distance, 1)
		{
			return
		}
		waiting[task.name] = []
		busy.insert(task.name)
		lastRun[task.name] = Date()
		Task { @MainActor in
			// iOS gives an app in the background a few seconds for what it is doing.
			let time = UIApplication.shared.beginBackgroundTask(withName: task.name)
			let result = await Tasks.run(task.name, data: ["locations": locations.map(LocationModule.export)], timeout: 25)
			if let error = result.error { NSLog("[sveltynx] The location task %@ failed: %@", task.name, error) }
			UIApplication.shared.endBackgroundTask(time)
			self.busy.remove(task.name)
			if let fresh = Tasks.find(task.name) { self.send(fresh) }
		}
	}

	nonisolated func locationManager(_ manager: CLLocationManager, didEnterRegion region: CLRegion) {
		Task { @MainActor in self.cross(region, entering: true) }
	}

	nonisolated func locationManager(_ manager: CLLocationManager, didExitRegion region: CLRegion) {
		Task { @MainActor in self.cross(region, entering: false) }
	}

	nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
		Task { @MainActor in
			for task in Tasks.of(type: "location") {
				_ = await Tasks.run(
					task.name, data: ["locations": []], error: ["code": (error as NSError).code, "message": error.localizedDescription])
			}
		}
	}

	private func cross(_ region: CLRegion, entering: Bool) {
		let parts = region.identifier.split(separator: "\u{1}", maxSplits: 1).map(String.init)
		guard parts.count == 2, let task = Tasks.find(parts[0]), task.type == "geofencing",
			var found = Self.regions(task).first(where: { $0["identifier"] as? String == parts[1] })
		else { return }
		found["state"] = entering ? 1 : 2
		Task { @MainActor in
			let time = UIApplication.shared.beginBackgroundTask(withName: task.name)
			let result = await Tasks.run(task.name, data: ["eventType": entering ? 1 : 2, "region": found], timeout: 25)
			if let error = result.error { NSLog("[sveltynx] The geofencing task %@ failed: %@", task.name, error) }
			UIApplication.shared.endBackgroundTask(time)
		}
	}
}
