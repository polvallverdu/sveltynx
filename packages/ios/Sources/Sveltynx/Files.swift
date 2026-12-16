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

/// A request's body of texts and files, put together in a file, as URLSession streams from one.
/// `fetch.ts` makes the list. Who calls it removes the file.
func joinParts(_ body: Data) throws -> URL {
	guard let parts = try JSONSerialization.jsonObject(with: body) as? [Any] else { throw URLError(.badURL) }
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
