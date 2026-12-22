#if SVELTYNX_MAPLIBRE
	import MapLibre
	import Sveltynx
	import UIKit

	private let markersId = "sveltynx-markers"
	private let linesId = "sveltynx-lines"
	private let shapesId = "sveltynx-shapes"
	private let clickable: Set<String> = ["\(markersId)-symbol", "\(linesId)-line", "\(shapesId)-fill"]

	/// MapLibre Native, when the app chose it with `maps: { ios: "maplibre" }`. Markers, lines and shapes
	/// are GeoJSON that MapLibre draws itself, as on Android.
	@MainActor final class MapLibreEngine: NSObject, MapEngine, @preconcurrency MLNMapViewDelegate {
		private weak var events: MapEvents?
		private let map = MLNMapView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
		private var style: MLNStyle?
		private var styleUrl: String?
		private var state = MapState()
		private var drawn = MapState()
		private var icons: [String: UIImage] = [:]
		private var isLoaded = false
		private var isQuiet = false

		var view: UIView { map }

		init(events: MapEvents, camera: CameraData?) {
			self.events = events
			super.init()
			map.delegate = self
			map.logoView.isHidden = true
			map.automaticallyAdjustsContentInset = false
			if let camera {
				map.setCenter(
					camera.at ?? CLLocationCoordinate2D(), zoomLevel: max((camera.zoom ?? 1) - mapLibreZoomOffset, 0),
					direction: camera.bearing ?? 0, animated: false)
				if let tilt = camera.tilt {
					let next = map.camera
					next.pitch = tilt
					map.setCamera(next, animated: false)
				}
			}
			let tap = UITapGestureRecognizer(target: self, action: #selector(tapped(_:)))
			tap.delegate = MapTapDelegate.shared
			// A double tap zooms, and is no tap.
			for other in map.gestureRecognizers ?? [] {
				if let double = other as? UITapGestureRecognizer, double.numberOfTapsRequired == 2 {
					tap.require(toFail: double)
				}
			}
			map.addGestureRecognizer(tap)
			map.addGestureRecognizer(UILongPressGestureRecognizer(target: self, action: #selector(pressed(_:))))
		}

		func update(_ next: MapState) {
			state = next
			if next.style != styleUrl {
				styleUrl = next.style
				style = nil
				drawn = MapState()
				map.styleURL = styleAddress(next.style)
			}
			let ui = next.ui
			map.compassView.isHidden = !(ui["compassEnabled"] as? Bool ?? true)
			map.allowsScrolling = ui["scrollGesturesEnabled"] as? Bool ?? true
			map.allowsZooming = ui["zoomGesturesEnabled"] as? Bool ?? true
			map.allowsRotating = ui["rotationGesturesEnabled"] as? Bool ?? true
			map.allowsTilting = ui["tiltGesturesEnabled"] as? Bool ?? true
			let properties = next.properties
			map.minimumZoomLevel = ((properties["minZoomPreference"] as? NSNumber)?.doubleValue).map { $0 - mapLibreZoomOffset } ?? 0
			map.maximumZoomLevel = ((properties["maxZoomPreference"] as? NSNumber)?.doubleValue).map { $0 - mapLibreZoomOffset } ?? 25.5
			map.showsUserLocation = properties["isMyLocationEnabled"] as? Bool ?? false
			let padding = next.padding
			let inset = { (key: String) in CGFloat((padding[key] as? NSNumber)?.doubleValue ?? 0) }
			map.contentInset = UIEdgeInsets(top: inset("top"), left: inset("start"), bottom: inset("bottom"), right: inset("end"))
			draw()
		}

		/// A style's address, or its JSON written to a file, as MapLibre loads styles from addresses.
		private func styleAddress(_ style: String) -> URL? {
			guard style.trimmingCharacters(in: .whitespaces).hasPrefix("{") else { return URL(string: style) }
			let file = FileManager.default.temporaryDirectory.appendingPathComponent("sveltynx-map-\(style.hashValue).json")
			try? style.write(to: file, atomically: true, encoding: .utf8)
			return file
		}

		func mapView(_ mapView: MLNMapView, didFinishLoading style: MLNStyle) {
			self.style = style
			addLayers(style)
			draw()
		}

		func mapViewDidFinishLoadingMap(_ mapView: MLNMapView) {
			guard !isLoaded else { return }
			isLoaded = true
			events?.loaded()
		}

		func mapViewRegionIsChanging(_ mapView: MLNMapView) {
			if !isQuiet { events?.cameraMoved(cameraEvent(), isIdle: false) }
		}

		func mapView(_ mapView: MLNMapView, regionDidChangeAnimated animated: Bool) {
			if !isQuiet { events?.cameraMoved(cameraEvent(), isIdle: true) }
		}

		private func expression(_ json: Any) -> NSExpression { NSExpression(mglJSONObject: json) }

		private func addLayers(_ style: MLNStyle) {
			let shapes = MLNShapeSource(identifier: shapesId, shape: nil)
			let lines = MLNShapeSource(identifier: linesId, shape: nil)
			let markers = MLNShapeSource(identifier: markersId, shape: nil)
			for source in [shapes, lines, markers] { style.addSource(source) }

			let fill = MLNFillStyleLayer(identifier: "\(shapesId)-fill", source: shapes)
			fill.fillColor = expression(["to-color", ["get", "fill"]])
			style.addLayer(fill)
			let outline = MLNLineStyleLayer(identifier: "\(shapesId)-line", source: shapes)
			outline.lineColor = expression(["to-color", ["get", "stroke"]])
			outline.lineWidth = expression(["get", "strokeWidth"])
			style.addLayer(outline)
			let line = MLNLineStyleLayer(identifier: "\(linesId)-line", source: lines)
			line.lineColor = expression(["to-color", ["get", "color"]])
			line.lineWidth = expression(["get", "width"])
			line.lineCap = NSExpression(forConstantValue: "round")
			line.lineJoin = NSExpression(forConstantValue: "round")
			style.addLayer(line)
			let symbol = MLNSymbolStyleLayer(identifier: "\(markersId)-symbol", source: markers)
			symbol.iconImageName = expression(["get", "image"])
			symbol.iconAnchor = NSExpression(forConstantValue: "top-left")
			symbol.iconOffset = expression(["get", "offset"])
			symbol.iconAllowsOverlap = NSExpression(forConstantValue: true)
			symbol.iconIgnoresPlacement = NSExpression(forConstantValue: true)
			symbol.symbolSortKey = expression(["get", "z"])
			symbol.text = expression(["get", "title"])
			symbol.textAnchor = NSExpression(forConstantValue: "top")
			symbol.textFontSize = NSExpression(forConstantValue: 12)
			symbol.textOptional = NSExpression(forConstantValue: true)
			symbol.textHaloWidth = NSExpression(forConstantValue: 1.5)
			style.addLayer(symbol)
		}

		private func draw() {
			guard let style else { return }
			let state = self.state
			if state.shapes != drawn.shapes, let source = style.source(withIdentifier: shapesId) as? MLNShapeSource {
				source.shape = MLNShapeCollectionFeature(
					shapes: state.shapes.map { shape in
						var ring = shape.points
						if let first = ring.first, let last = ring.last, first.latitude != last.latitude || first.longitude != last.longitude {
							ring.append(first)
						}
						let feature = MLNPolygonFeature(coordinates: ring, count: UInt(ring.count))
						feature.attributes = [
							"kind": shape.kind, "id": shape.id, "fill": shape.fill.css, "stroke": shape.stroke.css,
							"strokeWidth": shape.strokeWidth,
						]
						return feature
					})
			}
			if state.lines != drawn.lines, let source = style.source(withIdentifier: linesId) as? MLNShapeSource {
				source.shape = MLNShapeCollectionFeature(
					shapes: state.lines.map { line in
						let feature = MLNPolylineFeature(coordinates: line.points, count: UInt(line.points.count))
						feature.attributes = ["kind": "polyline", "id": line.id, "color": line.color.css, "width": line.width]
						return feature
					})
			}
			if state.markers != drawn.markers || state.dark != drawn.dark,
				let source = style.source(withIdentifier: markersId) as? MLNShapeSource
			{
				if let symbol = style.layer(withIdentifier: "\(markersId)-symbol") as? MLNSymbolStyleLayer {
					symbol.textColor = NSExpression(forConstantValue: state.dark ? UIColor.white : UIColor(white: 0.07, alpha: 1))
					symbol.textHaloColor = NSExpression(forConstantValue: state.dark ? UIColor.black : UIColor.white)
				}
				source.shape = MLNShapeCollectionFeature(shapes: state.markers.map { markerFeature(style, $0) })
			}
			drawn = state
		}

		/// A pin of its tint, or the marker's own picture once it has loaded.
		private func markerFeature(_ style: MLNStyle, _ marker: MarkerData) -> MLNPointFeature {
			let name: String
			let image: UIImage
			if let address = marker.icon, let icon = icons[address] {
				name = "sveltynx-icon-\(address.hashValue)"
				image = icon
			} else {
				if let address = marker.icon { loadIcon(address) }
				let tint = marker.tint ?? UIColor(red: 239 / 255, green: 68 / 255, blue: 68 / 255, alpha: 1)
				name = "sveltynx-pin-\(tint.css)-\(marker.text ?? "")"
				image = style.image(forName: name) ?? pin(tint, marker.text)
			}
			if style.image(forName: name) == nil { style.setImage(image, forName: name) }
			let feature = MLNPointFeature()
			feature.coordinate = marker.at
			feature.attributes = [
				"kind": marker.kind, "id": marker.id, "image": name, "title": marker.title ?? "", "z": marker.zIndex,
				// The anchor is where the coordinates are, as a part of the picture's size.
				"offset": [-image.size.width * marker.anchor.x, -image.size.height * marker.anchor.y],
			]
			return feature
		}

		private func pin(_ tint: UIColor, _ text: String?) -> UIImage {
			let size = CGSize(width: 28, height: 40)
			return UIGraphicsImageRenderer(size: size).image { context in
				let radius = size.width / 2
				let path = UIBezierPath(
					arcCenter: CGPoint(x: radius, y: radius), radius: radius - 1,
					startAngle: 0.75 * .pi, endAngle: 2.25 * .pi, clockwise: true)
				path.addLine(to: CGPoint(x: radius, y: size.height - 1))
				path.close()
				tint.setFill()
				path.fill()
				UIColor(white: 0, alpha: 0.35).setStroke()
				path.lineWidth = 1
				path.stroke()
				UIColor.white.setFill()
				if let text, !text.isEmpty {
					let label = String(text.prefix(3)) as NSString
					let attributes: [NSAttributedString.Key: Any] = [
						.font: UIFont.boldSystemFont(ofSize: 11), .foregroundColor: UIColor.white,
					]
					let box = label.size(withAttributes: attributes)
					label.draw(at: CGPoint(x: radius - box.width / 2, y: radius - box.height / 2), withAttributes: attributes)
				} else {
					context.cgContext.fillEllipse(
						in: CGRect(x: radius * 0.65, y: radius * 0.65, width: radius * 0.7, height: radius * 0.7))
				}
			}
		}

		private var loading: Set<String> = []

		private func loadIcon(_ address: String) {
			guard !loading.contains(address), let url = URL(string: currentAddress(address)) else { return }
			loading.insert(address)
			Task {
				let data = url.isFileURL ? try? Data(contentsOf: url) : try? await URLSession.shared.data(from: url).0
				guard let data, let image = UIImage(data: data) else { return }
				let size = CGSize(width: 32, height: 32 * image.size.height / max(image.size.width, 1))
				icons[address] = UIGraphicsImageRenderer(size: size).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
				drawn.markers = []
				draw()
			}
		}

		private func cameraEvent() -> [String: Any] {
			let bounds = map.visibleCoordinateBounds
			return [
				"coordinates": ["latitude": map.centerCoordinate.latitude, "longitude": map.centerCoordinate.longitude],
				"zoom": map.zoomLevel + mapLibreZoomOffset,
				"tilt": map.camera.pitch,
				"bearing": map.direction,
				"latitudeDelta": bounds.ne.latitude - bounds.sw.latitude,
				"longitudeDelta": bounds.ne.longitude - bounds.sw.longitude,
			]
		}

		func moveCamera(_ camera: CameraData, duration: Double, done: @escaping () -> Void) {
			let before = map.camera
			// Where the camera ends, worked out by going there at once.
			isQuiet = true
			map.setCenter(
				camera.at ?? map.centerCoordinate,
				zoomLevel: camera.zoom.map { max($0 - mapLibreZoomOffset, 0) } ?? map.zoomLevel,
				direction: camera.bearing ?? map.direction, animated: false)
			let target = map.camera
			if let tilt = camera.tilt { target.pitch = tilt }
			if duration <= 0 {
				if camera.tilt != nil { map.setCamera(target, animated: false) }
				isQuiet = false
				events?.cameraMoved(cameraEvent(), isIdle: true)
				return done()
			}
			map.setCamera(before, animated: false)
			isQuiet = false
			map.setCamera(
				target, withDuration: duration, animationTimingFunction: CAMediaTimingFunction(name: .easeInEaseOut),
				completionHandler: done)
		}

		func selectMarker(_ id: String?, zoom: Double?, moveCamera: Bool) {
			guard let marker = state.markers.first(where: { $0.id == id }), moveCamera else { return }
			self.moveCamera(CameraData(at: marker.at, zoom: zoom), duration: 0.3) {}
		}

		@objc private func tapped(_ tap: UITapGestureRecognizer) {
			let point = tap.location(in: map)
			let area = CGRect(x: point.x - 12, y: point.y - 12, width: 24, height: 24)
			if let hit = map.visibleFeatures(in: area, styleLayerIdentifiers: clickable).first,
				let kind = hit.attribute(forKey: "kind") as? String, let id = hit.attribute(forKey: "id") as? String
			{
				events?.clicked(kind: kind, id: id)
				return
			}
			events?.mapClicked(map.convert(point, toCoordinateFrom: map), isLong: false)
		}

		@objc private func pressed(_ press: UILongPressGestureRecognizer) {
			guard press.state == .began else { return }
			events?.mapClicked(map.convert(press.location(in: map), toCoordinateFrom: map), isLong: true)
		}
	}
#endif
