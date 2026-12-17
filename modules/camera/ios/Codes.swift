import AVFoundation
import CoreGraphics
import Vision

let noScanner = "The app was built without a scanner. \"media.scanner\" in sveltynx.config.js turns it on"

/// Expo's names, and Apple's for the camera and for pictures. UPC-A is EAN-13 that starts with 0.
private let kinds: [(name: String, camera: AVMetadataObject.ObjectType, picture: VNBarcodeSymbology)] = {
	var kinds: [(String, AVMetadataObject.ObjectType, VNBarcodeSymbology)] = [
		("aztec", .aztec, .aztec),
		("code39", .code39, .code39),
		("code93", .code93, .code93),
		("code128", .code128, .code128),
		("datamatrix", .dataMatrix, .dataMatrix),
		("ean8", .ean8, .ean8),
		("ean13", .ean13, .ean13),
		("itf14", .itf14, .itf14),
		("pdf417", .pdf417, .pdf417),
		("qr", .qr, .qr),
		("upc_e", .upce, .upce),
	]
	if #available(iOS 15.4, *) { kinds.append(("codabar", .codabar, .codabar)) }
	return kinds
}()

func appleTypes(_ names: Set<String>) -> [AVMetadataObject.ObjectType] {
	let wanted = names.contains("upc_a") ? names.union(["ean13"]) : names
	return kinds.filter { wanted.contains($0.name) }.map(\.camera)
}

func symbologies(_ names: Set<String>) -> [VNBarcodeSymbology] {
	let wanted = names.contains("upc_a") ? names.union(["ean13"]) : names
	return kinds.filter { wanted.contains($0.name) }.map(\.picture)
}

func typeName(_ type: AVMetadataObject.ObjectType) -> String? { kinds.first { $0.camera == type }?.name }

func typeName(_ symbology: VNBarcodeSymbology) -> String? { kinds.first { $0.picture == symbology }?.name }

/// [type] is one of the names that JavaScript uses. The [corners] go around the code.
struct Code {
	var type: String
	var data: String
	var corners: [CGPoint]

	/// The name that the page asked for, or nil for a kind that it did not ask for.
	func named(_ wanted: Set<String>) -> Code? {
		var code = self
		if type == "ean13", data.count == 13, data.hasPrefix("0"), wanted.contains("upc_a") {
			code.type = "upc_a"
			code.data = String(data.dropFirst())
		}
		// Readers know codes of this kind with any even number of digits.
		if code.type == "itf14", code.data.count != 14 { return nil }
		return wanted.contains(code.type) ? code : nil
	}

	var dictionary: [String: Any] {
		let xs = corners.map(\.x)
		let ys = corners.map(\.y)
		let left = xs.min() ?? 0
		let top = ys.min() ?? 0
		return [
			"type": type,
			"data": data,
			"cornerPoints": corners.map { ["x": Double($0.x), "y": Double($0.y)] },
			"bounds": [
				"origin": ["x": Double(left), "y": Double(top)],
				"size": ["width": Double((xs.max() ?? 0) - left), "height": Double((ys.max() ?? 0) - top)],
			],
		]
	}
}

/// Tells whether a code just came into sight, or came back after a second.
struct Sightings {
	private var seen: [String: TimeInterval] = [:]

	mutating func isNew(_ code: Code, now: TimeInterval) -> Bool {
		seen = seen.filter { now - $0.value <= 1 }
		return seen.updateValue(now, forKey: "\(code.type) \(code.data)") == nil
	}
}

/// The codes in a picture, with their corners in its pixels from the top left.
func readCodes(in image: CGImage, _ names: Set<String>) throws -> [Code] {
	let request = VNDetectBarcodesRequest()
	#if targetEnvironment(simulator)
		// The simulator can run Vision's revision 2 on the CPU.
		request.revision = 2
		request.usesCPUOnly = true
	#endif
	request.symbologies = symbologies(names)
	try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])
	let width = CGFloat(image.width)
	let height = CGFloat(image.height)
	// Vision's places go from 0 to 1, from the bottom left.
	let place = { (point: CGPoint) in CGPoint(x: point.x * width, y: (1 - point.y) * height) }
	var codes: [Code] = []
	var seen = Set<String>()
	for found in request.results ?? [] {
		guard let text = found.payloadStringValue, let type = typeName(found.symbology) else { continue }
		let corners = [found.topLeft, found.topRight, found.bottomRight, found.bottomLeft].map(place)
		guard let code = Code(type: type, data: text, corners: corners).named(names),
			seen.insert("\(code.type) \(code.data)").inserted
		else { continue }
		codes.append(code)
	}
	return codes
}
