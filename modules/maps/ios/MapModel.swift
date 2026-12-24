import CoreLocation
import Sveltynx
import UIKit

/// Zoom levels are Google's in the API. MapLibre's tiles are twice as wide, so it is one lower there.
let mapLibreZoomOffset = 1.0

struct MarkerData: Equatable {
	var kind: String
	var id: String
	var at: CLLocationCoordinate2D
	var title: String?
	var snippet: String?
	var tint: UIColor?
	var icon: String?
	var anchor: CGPoint
	var zIndex: Double
	var systemImage: String?
	var text: String?
	var showCallout: Bool

	static func == (a: MarkerData, b: MarkerData) -> Bool {
		a.kind == b.kind && a.id == b.id && a.at.latitude == b.at.latitude && a.at.longitude == b.at.longitude
			&& a.title == b.title && a.snippet == b.snippet && a.tint == b.tint && a.icon == b.icon
			&& a.anchor == b.anchor && a.zIndex == b.zIndex && a.systemImage == b.systemImage && a.text == b.text
			&& a.showCallout == b.showCallout
	}
}

struct LineData: Equatable {
	var id: String
	var points: [CLLocationCoordinate2D]
	var color: UIColor
	var width: Double
	var geodesic: Bool

	static func == (a: LineData, b: LineData) -> Bool {
		a.id == b.id && a.color == b.color && a.width == b.width && a.geodesic == b.geodesic
			&& a.points.map(\.latitude) == b.points.map(\.latitude) && a.points.map(\.longitude) == b.points.map(\.longitude)
	}
}

struct ShapeData: Equatable {
	var kind: String
	var id: String
	var points: [CLLocationCoordinate2D]
	var center: CLLocationCoordinate2D?
	var radius: Double
	var fill: UIColor
	var stroke: UIColor
	var strokeWidth: Double

	static func == (a: ShapeData, b: ShapeData) -> Bool {
		a.kind == b.kind && a.id == b.id && a.radius == b.radius && a.fill == b.fill && a.stroke == b.stroke
			&& a.strokeWidth == b.strokeWidth && a.points.map(\.latitude) == b.points.map(\.latitude)
			&& a.points.map(\.longitude) == b.points.map(\.longitude)
	}
}

struct CameraData {
	var at: CLLocationCoordinate2D?
	var zoom: Double?
	var tilt: Double?
	var bearing: Double?
}

/// Everything a map shows. The engines compare it with the last one and change only what differs.
struct MapState {
	var markers: [MarkerData] = []
	var lines: [LineData] = []
	var shapes: [ShapeData] = []
	var ui: [String: Any] = [:]
	var properties: [String: Any] = [:]
	var padding: [String: Any] = [:]
	var dark = false
	var style = ""
}

/// What the map tells the element.
protocol MapEvents: AnyObject {
	func loaded()
	func clicked(kind: String, id: String)
	func mapClicked(_ at: CLLocationCoordinate2D, isLong: Bool)
	func poiClicked(name: String, at: CLLocationCoordinate2D)
	func cameraMoved(_ camera: [String: Any], isIdle: Bool)
}

/// What Apple's and MapLibre's maps both do.
@MainActor protocol MapEngine: AnyObject {
	var view: UIView { get }
	func update(_ state: MapState)
	func moveCamera(_ camera: CameraData, duration: Double, done: @escaping () -> Void)
	func selectMarker(_ id: String?, zoom: Double?, moveCamera: Bool)
}

private let blue = UIColor(red: 29 / 255, green: 78 / 255, blue: 216 / 255, alpha: 1)

func json(_ text: String?) -> Any? {
	guard let data = text?.data(using: .utf8) else { return nil }
	return try? JSONSerialization.jsonObject(with: data)
}

func coordinate(_ value: Any?) -> CLLocationCoordinate2D {
	let object = value as? [String: Any] ?? [:]
	return CLLocationCoordinate2D(
		latitude: (object["latitude"] as? NSNumber)?.doubleValue ?? 0,
		longitude: (object["longitude"] as? NSNumber)?.doubleValue ?? 0)
}

private func number(_ value: Any?) -> Double? { (value as? NSNumber)?.doubleValue }

func parseMarkers(_ text: String?) -> [MarkerData] {
	(json(text) as? [[String: Any]] ?? []).map { item in
		let anchor = item["anchor"] as? [String: Any]
		return MarkerData(
			kind: item["kind"] as? String ?? "marker",
			id: item["id"] as? String ?? "",
			at: coordinate(item["coordinates"]),
			title: item["title"] as? String,
			snippet: item["snippet"] as? String,
			tint: cssColor(item["tintColor"] as? String ?? item["backgroundColor"] as? String),
			icon: item["icon"] as? String,
			anchor: CGPoint(x: number(anchor?["x"]) ?? 0.5, y: number(anchor?["y"]) ?? 1),
			zIndex: number(item["zIndex"]) ?? 0,
			systemImage: item["systemImage"] as? String,
			text: item["text"] as? String ?? item["monogram"] as? String,
			showCallout: item["showCallout"] as? Bool ?? false)
	}
}

func parseLines(_ text: String?) -> [LineData] {
	(json(text) as? [[String: Any]] ?? []).map { item in
		LineData(
			id: item["id"] as? String ?? "",
			points: (item["coordinates"] as? [Any] ?? []).map(coordinate),
			color: cssColor(item["color"] as? String) ?? blue,
			width: number(item["width"]) ?? 3,
			geodesic: item["geodesic"] as? Bool ?? (item["contourStyle"] as? String == "GEODESIC"))
	}
}

/// The lines with their ends, a list of coordinates for each.
func longer(_ lines: [LineData], _ ends: String?) -> [LineData] {
	guard let more = json(ends) as? [[Any]], more.count == lines.count else { return lines }
	return zip(lines, more).map { line, end in
		var line = line
		line.points += end.map(coordinate)
		return line
	}
}

func parseShapes(_ polygons: String?, _ circles: String?) -> [ShapeData] {
	let fill = blue.withAlphaComponent(0.3)
	let shapes = (json(polygons) as? [[String: Any]] ?? []).map { item in
		ShapeData(
			kind: "polygon", id: item["id"] as? String ?? "",
			points: (item["coordinates"] as? [Any] ?? []).map(coordinate), center: nil, radius: 0,
			fill: cssColor(item["color"] as? String) ?? fill, stroke: cssColor(item["lineColor"] as? String) ?? blue,
			strokeWidth: number(item["lineWidth"]) ?? 1)
	}
	return shapes
		+ (json(circles) as? [[String: Any]] ?? []).map { item in
			let center = coordinate(item["center"])
			let radius = number(item["radius"]) ?? 0
			return ShapeData(
				kind: "circle", id: item["id"] as? String ?? "", points: circleRing(center, radius), center: center,
				radius: radius, fill: cssColor(item["color"] as? String) ?? fill,
				stroke: cssColor(item["lineColor"] as? String) ?? blue, strokeWidth: number(item["lineWidth"]) ?? 1)
		}
}

func parseCamera(_ object: [String: Any]?) -> CameraData? {
	guard let object else { return nil }
	return CameraData(
		at: object["coordinates"].map(coordinate), zoom: number(object["zoom"]), tilt: number(object["tilt"]),
		bearing: number(object["bearing"]))
}

/// A circle on the earth as a ring of points, for maps that only draw polygons.
func circleRing(_ center: CLLocationCoordinate2D, _ radius: Double, steps: Int = 64) -> [CLLocationCoordinate2D] {
	let latitude = center.latitude * .pi / 180
	let longitude = center.longitude * .pi / 180
	let angle = radius / 6_371_008.8
	return (0...steps).map { step in
		let bearing = 2 * Double.pi * Double(step) / Double(steps)
		let lat = asin(sin(latitude) * cos(angle) + cos(latitude) * sin(angle) * cos(bearing))
		let lng = longitude + atan2(sin(bearing) * sin(angle) * cos(latitude), cos(angle) - sin(latitude) * sin(lat))
		return CLLocationCoordinate2D(latitude: lat * 180 / .pi, longitude: lng * 180 / .pi)
	}
}

/// A color as CSS writes it: `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()` or `rgba()`.
func cssColor(_ text: String?) -> UIColor? {
	guard let value = text?.trimmingCharacters(in: .whitespaces).lowercased(), !value.isEmpty else { return nil }
	if value.hasPrefix("#") {
		var hex = String(value.dropFirst())
		if hex.count == 3 || hex.count == 4 { hex = hex.map { "\($0)\($0)" }.joined() }
		guard hex.count == 6 || hex.count == 8, let number = UInt64(hex, radix: 16) else { return nil }
		let rgb = hex.count == 8 ? number >> 8 : number
		let alpha = hex.count == 8 ? Double(number & 0xff) / 255 : 1
		return UIColor(
			red: Double((rgb >> 16) & 0xff) / 255, green: Double((rgb >> 8) & 0xff) / 255,
			blue: Double(rgb & 0xff) / 255, alpha: alpha)
	}
	guard value.hasPrefix("rgb"), let open = value.firstIndex(of: "("), let close = value.lastIndex(of: ")") else {
		return nil
	}
	let parts = value[value.index(after: open)..<close]
		.split(whereSeparator: { ", /".contains($0) }).compactMap { Double($0) }
	guard parts.count >= 3 else { return nil }
	return UIColor(
		red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, alpha: parts.count > 3 ? parts[3] : 1)
}

/// `rgba()`, which MapLibre's expressions read.
extension UIColor {
	var css: String {
		var (r, g, b, a): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
		getRed(&r, green: &g, blue: &b, alpha: &a)
		return "rgba(\(Int(r * 255)), \(Int(g * 255)), \(Int(b * 255)), \(a))"
	}
}

/// Converts MapKit's visible longitude span to Google's zoom levels.
func zoomOf(longitudeDelta delta: Double, width: Double) -> Double {
	log2(360 * max(width, 1) / (256 * max(delta, 1e-9)))
}

/// Map SDKs add their own tap recognizers. Let both see a single tap.
final class MapTapDelegate: NSObject, UIGestureRecognizerDelegate {
	static let shared = MapTapDelegate()

	func gestureRecognizer(
		_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
	) -> Bool {
		true
	}
}

/// The pictures of markers, which both maps load the same way.
@MainActor final class MarkerIcons {
	enum Icon {
		/// The marker is not drawn yet, or a pin would show for a moment.
		case loading
		case picture(UIImage)
		/// The marker has no picture, or it could not be loaded.
		case pin
	}

	private var icons: [String: Icon] = [:]
	private let loaded: (String) -> Void

	/// `loaded` gets the address of each picture that has loaded, or failed to.
	init(loaded: @escaping (String) -> Void) { self.loaded = loaded }

	func icon(of marker: MarkerData) -> Icon {
		guard let address = marker.icon else { return .pin }
		if let icon = icons[address] { return icon }
		guard let url = URL(string: currentAddress(address)) else {
			icons[address] = .pin
			return .pin
		}
		icons[address] = .loading
		Task {
			let data = url.isFileURL ? try? Data(contentsOf: url) : try? await URLSession.shared.data(from: url).0
			icons[address] = data.flatMap { UIImage(data: $0) }.map { .picture(sized($0)) } ?? .pin
			loaded(address)
		}
		return .loading
	}

	private func sized(_ image: UIImage) -> UIImage {
		let size = CGSize(width: 32, height: 32 * image.size.height / max(image.size.width, 1))
		return UIGraphicsImageRenderer(size: size).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
	}
}
