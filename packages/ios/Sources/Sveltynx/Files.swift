import Foundation

/// The file of a `file://` address.
public func fileURL(_ uri: String) throws -> URL {
	if uri.hasPrefix("file://") {
		if let url = URL(string: uri), url.isFileURL, !url.path.isEmpty { return url }
		// An address with a space or the like is not one for `URL`.
		let path = String(uri.dropFirst("file://".count))
		if path.hasPrefix("/") { return URL(fileURLWithPath: path.removingPercentEncoding ?? path) }
	}
	throw ModuleError("ERR_INVALID_FILE_URI", "This needs an address that starts with file://, and got \(uri)")
}

/// What `fetch.ts` writes when a body has files.
func joinParts(_ body: Data) throws -> URL {
	guard let parts = try JSONSerialization.jsonObject(with: body) as? [Any] else { throw URLError(.badURL) }
	return try joinParts(parts)
}

/// A request's body of texts and `["file": address]`, put together in a file, as URLSession streams
/// from one. Who calls it removes the file.
public func joinParts(_ parts: [Any]) throws -> URL {
	let target = FileManager.default.temporaryDirectory.appendingPathComponent("sveltynx-upload-\(UUID().uuidString)")
	FileManager.default.createFile(atPath: target.path, contents: nil)
	do {
		let output = try FileHandle(forWritingTo: target)
		defer { try? output.close() }
		for part in parts {
			if let text = part as? String {
				try output.write(contentsOf: Data(text.utf8))
			} else if let uri = (part as? [String: Any])?["file"] as? String {
				let input = try FileHandle(forReadingFrom: fileURL(uri))
				defer { try? input.close() }
				// Each piece is let go before the next one, so a long video does not fill the memory.
				while try autoreleasepool(invoking: {
					guard let piece = try input.read(upToCount: 1 << 18), !piece.isEmpty else { return false }
					try output.write(contentsOf: piece)
					return true
				}) {}
			}
		}
	} catch {
		try? FileManager.default.removeItem(at: target)
		throw error
	}
	return target
}

/// The cookies of `fetch`, for modules that send requests of their own.
public enum AppCookies {
	/// The `cookie` header for an address.
	public static func header(for url: URL) -> String? { Http.shared.cookies(for: url) }

	/// Keeps the cookies of an answer.
	public static func keep(_ response: HTTPURLResponse, for url: URL) { Http.shared.keepCookies(response, for: url) }
}
