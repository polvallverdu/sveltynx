import Foundation
import UniformTypeIdentifiers

struct IncomingPacket: Decodable {
	let id: UUID
	let payloads: [IncomingPayload]

	static var group: URL? {
		guard let id = Bundle.main.object(forInfoDictionaryKey: "SveltynxShareAppGroup") as? String else { return nil }
		return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: id)
	}

	static func read() -> IncomingPacket? {
		guard let manifest = group?.appendingPathComponent("IncomingShare.json"),
			let data = try? Data(contentsOf: manifest) else { return nil }
		return try? JSONDecoder().decode(Self.self, from: data)
	}

	static func clear() {
		guard let group else { return }
		let manifest = group.appendingPathComponent("IncomingShare.json")
		let deleted = group.appendingPathComponent(UUID().uuidString + ".json")
		guard (try? FileManager.default.moveItem(at: manifest, to: deleted)) != nil else { return }
		defer { try? FileManager.default.removeItem(at: deleted) }
		if let data = try? Data(contentsOf: deleted), let packet = try? JSONDecoder().decode(Self.self, from: data) {
			let files = group.appendingPathComponent("IncomingShareFiles").appendingPathComponent(packet.id.uuidString)
			try? FileManager.default.removeItem(at: files)
		}
	}
}

struct IncomingPayload: Decodable {
	let value: String
	let shareType: String
	let mimeType: String?
	let originalName: String?
	let contentSize: Int?

	var raw: [String: Any?] { ["value": value, "shareType": shareType, "mimeType": mimeType] }

	func resolved() async throws -> [String: Any?] {
		let uri = URL(string: value)
		if shareType == "url", let uri, let scheme = uri.scheme, ["http", "https"].contains(scheme.lowercased()) {
			var request = URLRequest(url: uri)
			request.timeoutInterval = 15
			let (_, response) = try await URLSession.shared.bytes(for: request)
			let mime = response.mimeType ?? mimeType
			return result(
				uri: response.url ?? uri, type: Self.contentType(mime), mime: mime,
				name: response.suggestedFilename, size: response.expectedContentLength < 0 ? nil : Int(response.expectedContentLength)
			)
		}
		return result(
			uri: shareType == "text" ? nil : uri, type: shareType == "url" ? "website" : shareType,
			mime: mimeType, name: originalName, size: contentSize
		)
	}

	private func result(uri: URL?, type: String, mime: String?, name: String?, size: Int?) -> [String: Any?] {
		raw.merging([
			"contentUri": uri?.absoluteString, "contentType": type,
			"contentMimeType": mime, "originalName": name, "contentSize": size,
		]) { _, value in value }
	}

	private static func contentType(_ mime: String?) -> String {
		guard let mime else { return "website" }
		if mime == "text/html" { return "website" }
		for type in ["audio", "image", "video", "text"] where mime.hasPrefix(type + "/") { return type }
		return "file"
	}
}
