import Foundation
import Sveltynx
import UniformTypeIdentifiers

/// What is at a `file://` address.
enum Places {
	private static var files: FileManager { .default }

	static func isFolder(_ url: URL) -> Bool {
		var isFolder: ObjCBool = false
		return files.fileExists(atPath: url.path, isDirectory: &isFolder) && isFolder.boolValue
	}

	static func isFile(_ url: URL) -> Bool { exists(url) && !isFolder(url) }

	static func exists(_ url: URL) -> Bool { files.fileExists(atPath: url.path) }

	static func stat(_ url: URL, deep: Bool) throws -> [String: Any?] {
		let isThere = exists(url)
		let isFolder = isFolder(url)
		let attributes = isThere ? try files.attributesOfItem(atPath: url.path) : [:]
		let time = { (key: FileAttributeKey) in (attributes[key] as? Date).map { ($0.timeIntervalSince1970 * 1000).rounded() } }
		var size = isFolder ? nil : (attributes[.size] as? NSNumber)?.intValue
		if isFolder, deep {
			size = 0
			if let all = files.enumerator(at: url, includingPropertiesForKeys: [.fileSizeKey]) {
				for case let file as URL in all {
					size! += (try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
				}
			}
		}
		return [
			"exists": isThere,
			"isDirectory": isFolder,
			"size": size,
			"modificationTime": time(.modificationDate),
			"creationTime": time(.creationDate),
			"type": type(url.pathExtension),
			"name": nil,
		]
	}

	private static func type(_ ending: String) -> String? {
		// iOS takes it for a format of old Macs.
		if ending.lowercased() == "bin" { return "application/octet-stream" }
		return UTType(filenameExtension: ending)?.preferredMIMEType
	}

	static func list(_ url: URL) throws -> [[String: Any]] {
		if isFile(url) { throw ModuleError("ERR_INVALID_TYPE_FOLDER", "\(url.absoluteString) is a file") }
		guard exists(url) else { throw missing(url) }
		return try files.contentsOfDirectory(atPath: url.path).sorted().map {
			["name": $0, "isDirectory": isFolder(url.appendingPathComponent($0))]
		}
	}

	static func createFile(_ url: URL, intermediates: Bool, overwrite: Bool) throws {
		if isFolder(url) { throw ModuleError("ERR_INVALID_TYPE_FILE", "There is a folder at \(url.absoluteString)") }
		if exists(url), !overwrite { throw cannotCreate(url, "it is there already") }
		try makeParent(url, intermediates)
		try Data().write(to: url)
	}

	static func createDirectory(_ url: URL, intermediates: Bool, overwrite: Bool, idempotent: Bool) throws {
		if isFolder(url), idempotent { return }
		if exists(url) {
			guard overwrite else { throw cannotCreate(url, "it is there already") }
			try delete(url)
		}
		try makeParent(url, intermediates)
		try files.createDirectory(at: url, withIntermediateDirectories: false)
	}

	private static func makeParent(_ url: URL, _ intermediates: Bool) throws {
		let parent = url.deletingLastPathComponent()
		if isFolder(parent) { return }
		guard intermediates else {
			throw cannotCreate(url, "its folder is not there. With `intermediates` it would be made too")
		}
		try files.createDirectory(at: parent, withIntermediateDirectories: true)
	}

	static func delete(_ url: URL) throws {
		guard exists(url) else { throw ModuleError("ERR_UNABLE_TO_DELETE", "There is nothing at \(url.absoluteString)") }
		try files.removeItem(at: url)
	}

	static func open(_ url: URL) throws -> FileHandle {
		if isFolder(url) { throw ModuleError("ERR_INVALID_TYPE_FILE", "\(url.absoluteString) is a folder") }
		guard exists(url) else { throw missing(url) }
		return try FileHandle(forReadingFrom: url)
	}

	static func read(_ url: URL, from position: Int, length: Int?) throws -> Data {
		let file = try open(url)
		defer { try? file.close() }
		guard position >= 0, (length ?? 0) >= 0 else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "A position and a length cannot be below 0")
		}
		if position > 0 { try file.seek(toOffset: UInt64(position)) }
		if let length { return try file.read(upToCount: length) ?? Data() }
		return try file.readToEnd() ?? Data()
	}

	static func write(_ data: Data, to url: URL, append: Bool) throws {
		if isFolder(url) { throw ModuleError("ERR_INVALID_TYPE_FILE", "\(url.absoluteString) is a folder") }
		guard isFolder(url.deletingLastPathComponent()) else {
			throw ModuleError("ERR_UNABLE_TO_WRITE", "The folder of \(url.absoluteString) is not there")
		}
		guard append, exists(url) else { return try data.write(to: url) }
		let file = try FileHandle(forWritingTo: url)
		defer { try? file.close() }
		try file.seekToEnd()
		try file.write(contentsOf: data)
	}

	/// Copies or moves to an address that says the new name too. What fails leaves what was there.
	static func place(_ from: URL, at to: URL, overwrite: Bool, isMove: Bool) throws {
		guard exists(from) else { throw missing(from) }
		let (source, target) = (from.standardizedFileURL.path, to.standardizedFileURL.path)
		if source == target, isMove || overwrite { return }
		if target.hasPrefix(source + "/") {
			throw ModuleError("ERR_SOURCE_CONTAINS_DESTINATION", "A folder cannot go into itself")
		}
		if source.hasPrefix(target + "/") {
			throw ModuleError(
				"ERR_DESTINATION_CONTAINS_SOURCE", "This would write over the folder that \(from.absoluteString) is in")
		}
		if exists(to), !overwrite { throw taken(to) }
		guard isFolder(to.deletingLastPathComponent()) else {
			throw ModuleError("ERR_DESTINATION_DOES_NOT_EXIST", "The folder for \(to.absoluteString) is not there")
		}
		if isMove, !exists(to) { return try files.moveItem(at: from, to: to) }

		let fresh = to.deletingLastPathComponent().appendingPathComponent(".\(UUID().uuidString).part")
		defer { try? files.removeItem(at: fresh) }
		try files.copyItem(at: from, to: fresh)
		try put(fresh, at: to)
		if isMove { try files.removeItem(at: from) }
	}

	/// Gives a finished file its place, over what is there.
	static func put(_ fresh: URL, at target: URL) throws {
		if exists(target) { try files.removeItem(at: target) }
		try files.moveItem(at: fresh, to: target)
	}

	static func taken(_ url: URL) -> ModuleError {
		ModuleError("ERR_DESTINATION_ALREADY_EXISTS", "There is something at \(url.absoluteString) already")
	}

	private static func missing(_ url: URL) -> ModuleError {
		ModuleError("ERR_FILE_NOT_FOUND", "There is nothing at \(url.absoluteString)")
	}

	private static func cannotCreate(_ url: URL, _ why: String) -> ModuleError {
		ModuleError("ERR_UNABLE_TO_CREATE", "\(url.absoluteString) could not be made: \(why)")
	}
}
