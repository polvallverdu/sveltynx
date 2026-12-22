import CoreLocation
import Lynx
import Sveltynx
import UIKit

/// The phone's half of `<MapView>`. The lists come as JSON, each in its own prop.
final class MapElement: LynxUI<MapHost> {
	override func createView() -> MapHost? {
		let view = MapHost()
		view.send = { [weak self] event, detail in self?.send(event, detail) }
		return view
	}

	@objc(__lynx_prop_config__map_markers)
	class func markersConfig() -> [String] { ["markers", "setMarkers", "NSString*"] }
	@objc(__lynx_prop_config__map_polylines)
	class func polylinesConfig() -> [String] { ["polylines", "setPolylines", "NSString*"] }
	@objc(__lynx_prop_config__map_line_ends)
	class func lineEndsConfig() -> [String] { ["line-ends", "setLineEnds", "NSString*"] }
	@objc(__lynx_prop_config__map_polygons)
	class func polygonsConfig() -> [String] { ["polygons", "setPolygons", "NSString*"] }
	@objc(__lynx_prop_config__map_circles)
	class func circlesConfig() -> [String] { ["circles", "setCircles", "NSString*"] }
	@objc(__lynx_prop_config__map_ui)
	class func uiConfig() -> [String] { ["ui", "setUi", "NSString*"] }
	@objc(__lynx_prop_config__map_properties)
	class func propertiesConfig() -> [String] { ["properties", "setProperties", "NSString*"] }
	@objc(__lynx_prop_config__map_padding)
	class func paddingConfig() -> [String] { ["padding", "setPadding", "NSString*"] }
	@objc(__lynx_prop_config__map_camera)
	class func cameraConfig() -> [String] { ["camera", "setCamera", "NSString*"] }
	@objc(__lynx_prop_config__map_style)
	class func styleConfig() -> [String] { ["map-style", "setMapStyle", "NSString*"] }
	@objc(__lynx_prop_config__map_dark)
	class func darkConfig() -> [String] { ["dark", "setDark", "BOOL"] }
	@objc(__lynx_prop_config__map_listens)
	class func listensConfig() -> [String] { ["listens", "setListens", "NSString*"] }

	@objc(setMarkers:requestReset:)
	func setMarkers(_ value: String?, requestReset: Bool) { set(\.markers, value, requestReset) }
	@objc(setPolylines:requestReset:)
	func setPolylines(_ value: String?, requestReset: Bool) { set(\.polylines, value, requestReset) }
	@objc(setLineEnds:requestReset:)
	func setLineEnds(_ value: String?, requestReset: Bool) { set(\.lineEnds, value, requestReset) }
	@objc(setPolygons:requestReset:)
	func setPolygons(_ value: String?, requestReset: Bool) { set(\.polygons, value, requestReset) }
	@objc(setCircles:requestReset:)
	func setCircles(_ value: String?, requestReset: Bool) { set(\.circles, value, requestReset) }
	@objc(setUi:requestReset:)
	func setUi(_ value: String?, requestReset: Bool) { set(\.ui, value, requestReset) }
	@objc(setProperties:requestReset:)
	func setProperties(_ value: String?, requestReset: Bool) { set(\.properties, value, requestReset) }
	@objc(setPadding:requestReset:)
	func setPadding(_ value: String?, requestReset: Bool) { set(\.padding, value, requestReset) }
	@objc(setCamera:requestReset:)
	func setCamera(_ value: String?, requestReset: Bool) { set(\.camera, value, requestReset) }
	@objc(setMapStyle:requestReset:)
	func setMapStyle(_ value: String?, requestReset: Bool) { set(\.mapStyle, value, requestReset) }
	@objc(setListens:requestReset:)
	func setListens(_ value: String?, requestReset: Bool) { set(\.listens, value, requestReset) }

	@objc(setDark:requestReset:)
	func setDark(_ dark: Bool, requestReset: Bool) {
		view().dark = dark && !requestReset
		view().needsUpdate()
	}

	private func set(_ key: ReferenceWritableKeyPath<MapHost, String?>, _ value: String?, _ reset: Bool) {
		view()[keyPath: key] = reset ? nil : value
		view().needsUpdate()
	}
}

/// Reads a prop's text again only when it changed, and not when another prop did.
private final class Parsed<Value> {
	private var texts: [String?]?
	private var value: Value?

	func callAsFunction(_ texts: [String?], parse: ([String?]) -> Value) -> Value {
		if let value, texts == self.texts { return value }
		let value = parse(texts)
		self.texts = texts
		self.value = value
		return value
	}
}

/// The view of `<MapView>`. Lynx sets its props one by one, so it updates once after them.
final class MapHost: UIView, MapEvents {
	var send: (String, [String: Any]) -> Void = { _, _ in }
	var markers: String?
	var polylines: String?
	/// What comes after `polylines`, for each of them. A line that grows sends only this.
	var lineEnds: String?
	var polygons: String?
	var circles: String?
	var ui: String?
	var properties: String?
	var padding: String?
	var camera: String?
	var mapStyle: String?
	var listens: String?
	var dark = false

	private let parsedMarkers = Parsed<[MarkerData]>()
	private let parsedLines = Parsed<[LineData]>()
	private let longerLines = Parsed<[LineData]>()
	private let parsedShapes = Parsed<[ShapeData]>()
	private var engine: MapEngine?
	private var movedCamera: String?
	private var isUpdateQueued = false
	private var lastMove = Date.distantPast
	private var pendingMove: DispatchWorkItem?

	private var listened: Set<String> { Set((listens ?? "").split(separator: ",").map(String.init)) }

	func needsUpdate() {
		guard !isUpdateQueued else { return }
		isUpdateQueued = true
		DispatchQueue.main.async { [weak self] in
			self?.isUpdateQueued = false
			self?.update()
		}
	}

	private func update() {
		let state = MapState(
			markers: parsedMarkers([markers]) { parseMarkers($0[0]) },
			lines: longerLines([polylines, lineEnds]) { [parsedLines] in
				longer(parsedLines([$0[0]]) { parseLines($0[0]) }, $0[1])
			},
			shapes: parsedShapes([polygons, circles]) { parseShapes($0[0], $0[1]) },
			ui: json(ui) as? [String: Any] ?? [:], properties: json(properties) as? [String: Any] ?? [:],
			padding: json(padding) as? [String: Any] ?? [:], dark: dark, style: mapStyle ?? "")
		let engine: MapEngine
		if let made = self.engine {
			engine = made
		} else {
			engine = makeEngine(events: self, camera: parseCamera(json(camera) as? [String: Any]))
			engine.view.frame = bounds
			engine.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
			addSubview(engine.view)
			self.engine = engine
			movedCamera = camera
		}
		engine.update(state)
		if camera != movedCamera {
			movedCamera = camera
			if let next = parseCamera(json(camera) as? [String: Any]) { engine.moveCamera(next, duration: 0) {} }
		}
	}

	func setCamera(_ camera: CameraData, duration: Double, done: @escaping () -> Void) {
		guard let engine else { return done() }
		engine.moveCamera(camera, duration: duration, done: done)
	}

	func selectMarker(_ id: String?, zoom: Double?, moveCamera: Bool) {
		engine?.selectMarker(id, zoom: zoom, moveCamera: moveCamera)
	}

	func loaded() { send("maploaded", [:]) }

	func clicked(kind: String, id: String) { send("itemclick", ["kind": kind, "id": id]) }

	func mapClicked(_ at: CLLocationCoordinate2D, isLong: Bool) {
		let event = isLong ? "maplongclick" : "mapclick"
		if listened.contains(event) {
			send(event, ["coordinates": ["latitude": at.latitude, "longitude": at.longitude]])
		}
	}

	func poiClicked(name: String, at: CLLocationCoordinate2D) {
		if listened.contains("poiclick") {
			send("poiclick", ["name": name, "coordinates": ["latitude": at.latitude, "longitude": at.longitude]])
		}
	}

	/// At most 10 times a second while it moves, and once when it stops.
	func cameraMoved(_ camera: [String: Any], isIdle: Bool) {
		guard listened.contains("cameramove") else { return }
		pendingMove?.cancel()
		pendingMove = nil
		let since = Date().timeIntervalSince(lastMove)
		if isIdle || since >= 0.1 {
			lastMove = Date()
			send("cameramove", camera)
			return
		}
		let later = DispatchWorkItem { [weak self] in
			self?.lastMove = Date()
			self?.send("cameramove", camera)
		}
		pendingMove = later
		DispatchQueue.main.asyncAfter(deadline: .now() + (0.1 - since), execute: later)
	}
}

/// MapLibre when the app chose it, as only then is it linked. Apple's map otherwise.
@MainActor private func makeEngine(events: MapEvents, camera: CameraData?) -> MapEngine {
	#if SVELTYNX_MAPLIBRE
		return MapLibreEngine(events: events, camera: camera)
	#else
		return AppleEngine(events: events, camera: camera)
	#endif
}

final class MapsModule: NativeModule {
	override func define() {
		asyncFunction("getPermissions") { _ in await Self.permission() }
		asyncFunction("requestPermissions") { _ in
			// iOS ends an app that asks without saying why.
			guard Bundle.main.object(forInfoDictionaryKey: "NSLocationWhenInUseUsageDescription") != nil else {
				throw ModuleError(
					"ERR_NO_LOCATION", "The app may not ask for the location: set maps.userLocation in sveltynx.config.js")
			}
			await LocationAsker.shared.ask()
			return await Self.permission()
		}
		asyncFunction("setCameraPosition") { [weak self] args in
			let options = try args.options(1)
			let coordinates = options["coordinates"] as? Options
			let camera = CameraData(
				at: try coordinates.map {
					CLLocationCoordinate2D(latitude: try $0.doubleOrNil("latitude") ?? 0, longitude: try $0.doubleOrNil("longitude") ?? 0)
				},
				zoom: try options.doubleOrNil("zoom"), tilt: try options.doubleOrNil("tilt"),
				bearing: try options.doubleOrNil("bearing"))
			let duration = (try options.doubleOrNil("duration") ?? 0) / 1000
			guard let host = try await self?.host(try args.int(0)) else { return nil }
			await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
				Task { @MainActor in host.setCamera(camera, duration: duration) { done.resume() } }
			}
			return nil
		}
		asyncFunction("selectMarker") { [weak self] args in
			let options = try args.options(2)
			let id = try args.stringOrNil(1)
			let zoom = try options.doubleOrNil("zoom")
			let move = try options.boolOrNil("moveCamera") ?? true
			guard let host = try await self?.host(try args.int(0)) else { return nil }
			await MainActor.run { host.selectMarker(id, zoom: zoom, moveCamera: move) }
			return nil
		}
	}

	@MainActor private func host(_ id: Int) throws -> MapHost {
		let element: MapElement = try element(id)
		return element.view()
	}

	@MainActor private static func permission() -> [String: Any] {
		switch CLLocationManager().authorizationStatus {
		case .authorizedAlways, .authorizedWhenInUse: return permissionResponse("granted")
		case .denied, .restricted: return permissionResponse("denied")
		default: return permissionResponse("undetermined")
		}
	}
}

/// Asks once, and waits for the answer.
@MainActor private final class LocationAsker: NSObject, CLLocationManagerDelegate {
	static let shared = LocationAsker()
	private let manager = CLLocationManager()
	private var waiting: [CheckedContinuation<Void, Never>] = []

	func ask() async {
		guard manager.authorizationStatus == .notDetermined else { return }
		await withCheckedContinuation {
			waiting.append($0)
			manager.requestWhenInUseAuthorization()
		}
	}

	override init() {
		super.init()
		manager.delegate = self
	}

	nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
		Task { @MainActor in
			guard manager.authorizationStatus != .notDetermined else { return }
			for one in self.waiting { one.resume() }
			self.waiting = []
		}
	}
}
