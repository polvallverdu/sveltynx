import MapKit
import UIKit

/// A marker on Apple's map, which keeps what the page gave it.
private final class Pin: NSObject, MKAnnotation {
	var data: MarkerData
	dynamic var coordinate: CLLocationCoordinate2D
	var title: String? { data.title }
	var subtitle: String? { data.snippet }

	init(_ data: MarkerData) {
		self.data = data
		coordinate = data.at
	}
}

private final class Line: MKPolyline { var data: LineData? }
private final class GeodesicLine: MKGeodesicPolyline { var data: LineData? }
private final class Shape: MKPolygon { var data: ShapeData? }
private final class Round: MKCircle { var data: ShapeData? }

/// Apple's map, from MapKit. It needs no key and adds nothing to the app.
@MainActor final class AppleEngine: NSObject, MapEngine, MKMapViewDelegate {
	private weak var events: MapEvents?
	private let map = MKMapView()
	private var state = MapState()
	private var pins: [String: Pin] = [:]
	private var overlays: [String: (Any, MKOverlay)] = [:]
	private var isLoaded = false
	private var pendingCamera: CameraData?
	private var icons: [String: UIImage] = [:]

	var view: UIView { map }

	init(events: MapEvents, camera: CameraData?) {
		self.events = events
		super.init()
		map.delegate = self
		pendingCamera = camera
		let tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
		tap.delegate = Simultaneous.shared
		map.addGestureRecognizer(tap)
		let press = UILongPressGestureRecognizer(target: self, action: #selector(pressed(_:)))
		map.addGestureRecognizer(press)
	}

	func update(_ next: MapState) {
		map.overrideUserInterfaceStyle = next.dark ? .dark : .light
		let properties = next.properties
		switch properties["mapType"] as? String {
		case "HYBRID": map.mapType = .hybrid
		case "SATELLITE", "IMAGERY": map.mapType = .satellite
		default: map.mapType = .standard
		}
		map.showsTraffic = properties["isTrafficEnabled"] as? Bool ?? false
		map.showsBuildings = properties["isBuildingEnabled"] as? Bool ?? true
		map.showsUserLocation = properties["isMyLocationEnabled"] as? Bool ?? false
		let minimum = (properties["minZoomPreference"] as? NSNumber)?.doubleValue
		let maximum = (properties["maxZoomPreference"] as? NSNumber)?.doubleValue
		if minimum != nil || maximum != nil {
			// MapKit limits the distance of the camera, which a zoom level becomes at the map's width.
			let meters = { (zoom: Double) in 40_075_016 * Double(max(self.map.bounds.width, 1)) / (256 * pow(2, zoom)) * 2 }
			map.cameraZoomRange = MKMapView.CameraZoomRange(
				minCenterCoordinateDistance: maximum.map(meters) ?? 0,
				maxCenterCoordinateDistance: minimum.map(meters) ?? .greatestFiniteMagnitude)
		}
		let ui = next.ui
		map.showsCompass = ui["compassEnabled"] as? Bool ?? true
		map.showsScale = ui["scaleBarEnabled"] as? Bool ?? false
		map.isScrollEnabled = ui["scrollGesturesEnabled"] as? Bool ?? true
		map.isZoomEnabled = ui["zoomGesturesEnabled"] as? Bool ?? true
		map.isRotateEnabled = ui["rotationGesturesEnabled"] as? Bool ?? true
		map.isPitchEnabled = ui["tiltGesturesEnabled"] as? Bool ?? true
		let padding = next.padding
		let inset = { (key: String) in CGFloat((padding[key] as? NSNumber)?.doubleValue ?? 0) }
		map.layoutMargins = UIEdgeInsets(top: inset("top"), left: inset("start"), bottom: inset("bottom"), right: inset("end"))
		if next.markers != state.markers { placeMarkers(next.markers) }
		if next.lines != state.lines || next.shapes != state.shapes { placeOverlays(next) }
		state = next
		if let camera = pendingCamera, map.bounds.width > 0 {
			pendingCamera = nil
			moveCamera(camera, duration: 0) {}
		}
	}

	private func placeMarkers(_ wanted: [MarkerData]) {
		let keep = Set(wanted.map { "\($0.kind):\($0.id)" })
		for (key, pin) in pins where !keep.contains(key) {
			map.removeAnnotation(pin)
			pins[key] = nil
		}
		for data in wanted {
			let key = "\(data.kind):\(data.id)"
			if let pin = pins[key] {
				if pin.data == data { continue }
				map.removeAnnotation(pin)
			}
			let pin = Pin(data)
			pins[key] = pin
			map.addAnnotation(pin)
			if data.showCallout { map.selectAnnotation(pin, animated: false) }
			if let icon = data.icon, icons[icon] == nil { loadIcon(icon) }
		}
	}

	private func loadIcon(_ address: String) {
		guard let url = URL(string: address) else { return }
		Task {
			let data: Data?
			if url.isFileURL {
				data = try? Data(contentsOf: url)
			} else {
				data = try? await URLSession.shared.data(from: url).0
			}
			guard let data, let image = UIImage(data: data) else { return }
			let width: CGFloat = 32
			let size = CGSize(width: width, height: width * image.size.height / max(image.size.width, 1))
			icons[address] = UIGraphicsImageRenderer(size: size).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
			// Shown again, now with the picture.
			for pin in pins.values where pin.data.icon == address {
				map.removeAnnotation(pin)
				map.addAnnotation(pin)
			}
		}
	}

	private func placeOverlays(_ next: MapState) {
		map.removeOverlays(overlays.values.map(\.1))
		overlays = [:]
		for shape in next.shapes {
			let overlay: MKOverlay
			if shape.kind == "circle", let center = shape.center {
				let round = Round(center: center, radius: shape.radius)
				round.data = shape
				overlay = round
			} else {
				let polygon = Shape(coordinates: shape.points, count: shape.points.count)
				polygon.data = shape
				overlay = polygon
			}
			overlays["\(shape.kind):\(shape.id)"] = (shape, overlay)
			map.addOverlay(overlay)
		}
		for line in next.lines {
			let overlay: MKOverlay
			if line.geodesic {
				let geodesic = GeodesicLine(coordinates: line.points, count: line.points.count)
				geodesic.data = line
				overlay = geodesic
			} else {
				let straight = Line(coordinates: line.points, count: line.points.count)
				straight.data = line
				overlay = straight
			}
			overlays["polyline:\(line.id)"] = (line, overlay)
			map.addOverlay(overlay)
		}
	}

	func moveCamera(_ camera: CameraData, duration: Double, done: @escaping () -> Void) {
		guard map.bounds.width > 0 else {
			pendingCamera = camera
			return done()
		}
		let now = map.camera
		let center = camera.at ?? map.centerCoordinate
		var span = map.region.span
		if let zoom = camera.zoom {
			let delta = longitudeDelta(zoom: zoom, width: Double(map.bounds.width))
			span = MKCoordinateSpan(latitudeDelta: delta * Double(map.bounds.height / map.bounds.width), longitudeDelta: delta)
		}
		let move = {
			self.map.setRegion(MKCoordinateRegion(center: center, span: span), animated: false)
			if camera.tilt != nil || camera.bearing != nil {
				let next = self.map.camera.copy() as! MKMapCamera
				next.pitch = camera.tilt ?? now.pitch
				next.heading = camera.bearing ?? now.heading
				self.map.camera = next
			}
		}
		if duration <= 0 {
			move()
			return done()
		}
		UIView.animate(withDuration: duration, animations: move) { _ in done() }
	}

	func selectMarker(_ id: String?, zoom: Double?, moveCamera: Bool) {
		guard let id else {
			for one in map.selectedAnnotations { map.deselectAnnotation(one, animated: true) }
			return
		}
		guard let pin = pins["marker:\(id)"] ?? pins["annotation:\(id)"] else { return }
		map.selectAnnotation(pin, animated: true)
		if moveCamera { self.moveCamera(CameraData(at: pin.coordinate, zoom: zoom), duration: 0.3) {} }
	}

	private func cameraEvent() -> [String: Any] {
		let region = map.region
		return [
			"coordinates": ["latitude": region.center.latitude, "longitude": region.center.longitude],
			"zoom": zoomOf(longitudeDelta: region.span.longitudeDelta, width: Double(map.bounds.width)),
			"tilt": map.camera.pitch,
			"bearing": map.camera.heading,
			"latitudeDelta": region.span.latitudeDelta,
			"longitudeDelta": region.span.longitudeDelta,
		]
	}

	// MARK: Taps

	@objc private func tapped(_ tap: UITapGestureRecognizer) {
		let point = tap.location(in: map)
		// A tap on a marker is the marker's.
		if let hit = map.hitTest(point, with: nil), hit is MKAnnotationView || hit.superview is MKAnnotationView {
			return
		}
		let at = map.convert(point, toCoordinateFrom: map)
		let mapPoint = MKMapPoint(at)
		// A finger is about 20 points wide, in map points at this zoom.
		let finger = CGFloat(20 * map.visibleMapRect.size.width / Double(max(map.bounds.width, 1)))
		// Lines first, as they lie over shapes.
		let ordered = overlays.values.sorted { ($0.0 is LineData ? 0 : 1) < ($1.0 is LineData ? 0 : 1) }
		for (data, overlay) in ordered {
			guard let renderer = map.renderer(for: overlay) as? MKOverlayPathRenderer, let path = renderer.path else { continue }
			let inside = renderer.point(for: mapPoint)
			if let line = data as? LineData {
				let near = path.copy(strokingWithWidth: finger, lineCap: .round, lineJoin: .round, miterLimit: 1)
				if near.contains(inside) {
					events?.clicked(kind: "polyline", id: line.id)
					return
				}
			} else if let shape = data as? ShapeData, path.contains(inside) {
				events?.clicked(kind: shape.kind, id: shape.id)
				return
			}
		}
		events?.mapClicked(at, isLong: false)
	}

	@objc private func pressed(_ press: UILongPressGestureRecognizer) {
		guard press.state == .began else { return }
		events?.mapClicked(map.convert(press.location(in: map), toCoordinateFrom: map), isLong: true)
	}

	// MARK: MKMapViewDelegate

	func mapView(_ mapView: MKMapView, viewFor annotation: MKAnnotation) -> MKAnnotationView? {
		guard let pin = annotation as? Pin else { return nil }
		if let icon = pin.data.icon, let image = icons[icon] {
			let view = MKAnnotationView(annotation: pin, reuseIdentifier: nil)
			view.image = image
			view.centerOffset = CGPoint(
				x: (0.5 - pin.data.anchor.x) * image.size.width, y: (0.5 - pin.data.anchor.y) * image.size.height)
			view.canShowCallout = pin.data.title != nil
			view.zPriority = MKAnnotationViewZPriority(rawValue: Float(pin.data.zIndex))
			return view
		}
		let view = MKMarkerAnnotationView(annotation: pin, reuseIdentifier: nil)
		view.markerTintColor = pin.data.tint
		if let symbol = pin.data.systemImage { view.glyphImage = UIImage(systemName: symbol) }
		if let text = pin.data.text { view.glyphText = String(text.prefix(3)) }
		view.zPriority = MKAnnotationViewZPriority(rawValue: Float(pin.data.zIndex))
		return view
	}

	func mapView(_ mapView: MKMapView, didSelect view: MKAnnotationView) {
		guard let pin = view.annotation as? Pin else { return }
		events?.clicked(kind: pin.data.kind, id: pin.data.id)
	}

	func mapView(_ mapView: MKMapView, rendererFor overlay: MKOverlay) -> MKOverlayRenderer {
		switch overlay {
		case let line as Line:
			let renderer = MKPolylineRenderer(polyline: line)
			renderer.strokeColor = line.data?.color
			renderer.lineWidth = CGFloat(line.data?.width ?? 3)
			return renderer
		case let line as GeodesicLine:
			let renderer = MKPolylineRenderer(polyline: line)
			renderer.strokeColor = line.data?.color
			renderer.lineWidth = CGFloat(line.data?.width ?? 3)
			return renderer
		case let shape as Shape:
			let renderer = MKPolygonRenderer(polygon: shape)
			renderer.fillColor = shape.data?.fill
			renderer.strokeColor = shape.data?.stroke
			renderer.lineWidth = CGFloat(shape.data?.strokeWidth ?? 1)
			return renderer
		case let round as Round:
			let renderer = MKCircleRenderer(circle: round)
			renderer.fillColor = round.data?.fill
			renderer.strokeColor = round.data?.stroke
			renderer.lineWidth = CGFloat(round.data?.strokeWidth ?? 1)
			return renderer
		default:
			return MKOverlayRenderer(overlay: overlay)
		}
	}

	func mapViewDidFinishRenderingMap(_ mapView: MKMapView, fullyRendered: Bool) {
		guard !isLoaded else { return }
		isLoaded = true
		events?.loaded()
	}

	func mapViewDidChangeVisibleRegion(_ mapView: MKMapView) {
		events?.cameraMoved(cameraEvent(), isIdle: false)
	}

	func mapView(_ mapView: MKMapView, regionDidChangeAnimated animated: Bool) {
		events?.cameraMoved(cameraEvent(), isIdle: true)
		if let camera = pendingCamera, map.bounds.width > 0 {
			pendingCamera = nil
			moveCamera(camera, duration: 0) {}
		}
	}
}

/// Our tap does not take taps away from MapKit's own.
private final class Simultaneous: NSObject, UIGestureRecognizerDelegate {
	static let shared = Simultaneous()
	func gestureRecognizer(_ a: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith b: UIGestureRecognizer) -> Bool {
		true
	}
}
