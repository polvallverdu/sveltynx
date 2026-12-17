import CryptoKit
import Sveltynx
import UIKit
import UniformTypeIdentifiers

final class FileSystemModule: NativeModule {
	private var picking: Picking?
	private lazy var transfers = Transfers { [weak self] id, done, total in
		self?.emit("progress", ["id": id, "done": done, "total": total])
	}

	override func define() {
		function("folders") { _ in
			let find = { (folder: FileManager.SearchPathDirectory) in
				FileManager.default.urls(for: folder, in: .userDomainMask)[0].absoluteString
			}
			return [
				"document": find(.documentDirectory),
				"cache": find(.cachesDirectory),
				"bundle": Bundle.main.bundleURL.absoluteString,
			]
		}
		both("space") { _ in
			let home = URL(fileURLWithPath: NSHomeDirectory())
			let disk = try home.resourceValues(forKeys: [.volumeTotalCapacityKey, .volumeAvailableCapacityForImportantUsageKey])
			return [
				"total": disk.volumeTotalCapacity ?? 0, "available": disk.volumeAvailableCapacityForImportantUsage ?? 0,
			] as [String: Any]
		}

		both("stat") { args in try Places.stat(readable(args.string(0)), deep: args.bool(1)) }
		both("list") { args in try Places.list(readable(args.string(0))) }
		both("createFile") { args in
			let options = try args.options(1)
			try Places.createFile(
				fileURL(args.string(0)), intermediates: options.boolOrNil("intermediates") ?? false,
				overwrite: options.boolOrNil("overwrite") ?? false)
			return nil
		}
		both("createDirectory") { args in
			let options = try args.options(1)
			try Places.createDirectory(
				fileURL(args.string(0)), intermediates: options.boolOrNil("intermediates") ?? false,
				overwrite: options.boolOrNil("overwrite") ?? false, idempotent: options.boolOrNil("idempotent") ?? false)
			return nil
		}
		both("delete") { args in
			try Places.delete(owned(args.string(0)))
			return nil
		}
		for name in ["copy", "move"] {
			both(name) { args in
				let from = try name == "move" ? owned(args.string(0)) : readable(args.string(0))
				try Places.place(from, at: fileURL(args.string(1)), overwrite: args.bool(2), isMove: name == "move")
				return nil
			}
		}

		both("read") { args in
			let data = try Places.read(readable(args.string(0)), from: args.intOrNil(2) ?? 0, length: args.intOrNil(3))
			switch try args.string(1) {
			case "utf8": return String(decoding: data, as: UTF8.self)
			case "base64": return data.base64EncodedString()
			default: return data
			}
		}
		both("write") { args in
			let data: Data
			if let bytes = args[1] as? Data {
				data = bytes
			} else if try args.string(2) == "base64" {
				guard let bytes = try Data(base64Encoded: args.string(1), options: .ignoreUnknownCharacters) else {
					throw ModuleError("ERR_INVALID_ARGUMENT", "The text is not in Base64")
				}
				data = bytes
			} else {
				data = Data(try args.string(1).utf8)
			}
			try Places.write(data, to: fileURL(args.string(0)), append: args.bool(3))
			return nil
		}
		both("digest") { args in
			let file = try readable(args.string(0))
			switch try args.string(1) {
			case "MD5": return try digest(file, Insecure.MD5())
			case "SHA-1": return try digest(file, Insecure.SHA1())
			case "SHA-256": return try digest(file, SHA256())
			case "SHA-384": return try digest(file, SHA384())
			case "SHA-512": return try digest(file, SHA512())
			default: throw ModuleError("ERR_INVALID_ARGUMENT", "iOS has no digest with this name")
			}
		}
		both("contentUri") { _ in
			throw ModuleError("ERR_UNAVAILABLE", "Only Android has addresses that start with content://")
		}

		function("open") { args in
			try OpenFile(args.string(1) == "r" ? readable(args.string(0)) : fileURL(args.string(0)), mode: args.string(1))
		}
		sharedClass("FileHandle", OpenFile.self) { handle in
			handle.function("close") { file, _ in
				try file.close()
				return nil
			}
			handle.function("readBytesSync") { file, args in try file.read(args.int(0)) }
			handle.asyncFunction("readBytes") { file, args in try file.read(args.int(0)) }
			handle.function("writeBytesSync") { file, args in
				try file.write(args.data(0))
				return nil
			}
			handle.asyncFunction("writeBytes") { file, args in
				try file.write(args.data(0))
				return nil
			}
			// Nil once it is closed.
			handle.property(
				"offset",
				get: { file -> Any? in
					guard file.isOpen else { return nil }
					return try file.offset()
				},
				set: { file, args in try file.seek(args.int(0)) })
			handle.property(
				"size",
				get: { file -> Any? in
					guard file.isOpen else { return nil }
					return try file.size()
				})
		}

		function("watch") { args in try Watcher(fileURL(args.string(0)), debounce: args.options(1).intOrNil("debounce") ?? 100) }
		sharedClass("Watcher", Watcher.self) { _ in }

		asyncFunction("pick") { [weak self] args in
			let options = try args.options(0)
			let names = try options.list("mimeTypes")
			let types = try (0..<names.count).map { try Self.type(names.string($0)) }
			let urls = try await self?.pick(types, several: options.bool("multipleFiles")) ?? []
			return urls.map { $0.absoluteString }
		}

		asyncFunction("download") { [weak self] args in try await self?.transfers.download(args.int(0), args.options(1)) }
		asyncFunction("upload") { [weak self] args in try await self?.transfers.upload(args.int(0), args.options(1)) }
		asyncFunction("stop") { [weak self] args in
			try self?.transfers.stop(args.int(0), keep: args.bool(1))
			return nil
		}
		asyncFunction("discard") { args in
			if let part = Part(resumeData: try args.string(0)) { try? FileManager.default.removeItem(at: part.file) }
			return nil
		}
	}

	override func onDestroy() {
		transfers.stopAll()
	}

	/// For JavaScript's `textSync` and `text`.
	private func both(_ name: String, _ body: @escaping (Args) throws -> Any?) {
		function(name, body)
		asyncFunction(name) { args in try body(args) }
	}

	// MARK: The picker

	private static func type(_ mime: String) -> UTType {
		switch mime {
		case "*/*": return .item
		case "image/*": return .image
		case "video/*": return .movie
		case "audio/*": return .audio
		case "text/*": return .text
		default: return UTType(mimeType: mime) ?? .item
		}
	}

	@MainActor
	private func pick(_ types: [UTType], several: Bool) async throws -> [URL] {
		guard picking == nil else { return [] }
		guard let controller else { throw ModuleError("ERR_NO_SCREEN", "The app has no screen to open the picker from") }
		// A copy, as the app may read another app's file only for now.
		let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
		picker.allowsMultipleSelection = several
		let picking = Picking()
		self.picking = picking
		defer { self.picking = nil }
		picker.delegate = picking
		picker.presentationController?.delegate = picking
		return await withCheckedContinuation { continuation in
			picking.continuation = continuation
			controller.present(picker, animated: true)
		}
	}
}

/// A file that is only read. It can be one that came with the app.
private func readable(_ uri: String) throws -> URL { try fileURL(currentAddress(uri)) }

/// A file that goes away.
private func owned(_ uri: String) throws -> URL {
	if uri.hasPrefix("asset:") { throw ModuleError("ERR_UNABLE_TO_DELETE", "What came with the app cannot be deleted") }
	return try fileURL(uri)
}

private final class Picking: NSObject, UIDocumentPickerDelegate, UIAdaptivePresentationControllerDelegate {
	var continuation: CheckedContinuation<[URL], Never>?

	private func finish(_ urls: [URL]) {
		continuation?.resume(returning: urls)
		continuation = nil
	}

	func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { finish(urls) }
	func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { finish([]) }
	func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish([]) }
}

private func digest<Hash: HashFunction>(_ file: URL, _ start: Hash) throws -> String {
	var hash = start
	let input = try Places.open(file)
	defer { try? input.close() }
	while try autoreleasepool(invoking: {
		guard let piece = try input.read(upToCount: 1 << 18), !piece.isEmpty else { return false }
		hash.update(data: piece)
		return true
	}) {}
	return hash.finalize().map { String(format: "%02x", $0) }.joined()
}

/// An open file, JavaScript's `FileHandle`. The modes are those of `FileMode` in `types.ts`.
private final class OpenFile: SharedObject {
	private let file: FileHandle
	private let mode: String
	private let lock = NSLock()
	private var closed = false

	var isOpen: Bool {
		lock.lock()
		defer { lock.unlock() }
		return !closed
	}

	init(_ url: URL, mode: String) throws {
		guard Places.isFile(url) else { throw ModuleError("ERR_FILE_NOT_FOUND", "There is no file at \(url.absoluteString)") }
		self.mode = mode
		switch mode {
		case "r": file = try FileHandle(forReadingFrom: url)
		case "rw": file = try FileHandle(forUpdating: url)
		default: file = try FileHandle(forWritingTo: url)
		}
		if mode == "wt" { try file.truncate(atOffset: 0) }
		if mode == "wa" { try file.seekToEnd() }
		super.init()
	}

	/// Runs `body` with the lock, if the file is still open.
	private func whileOpen<Value>(_ body: () throws -> Value) throws -> Value {
		lock.lock()
		defer { lock.unlock() }
		guard !closed else { throw ModuleError("ERR_FILE_CLOSED", "This file was closed") }
		return try body()
	}

	func read(_ length: Int) throws -> Data {
		guard mode == "r" || mode == "rw" else {
			throw ModuleError("ERR_FILE_MODE", "This file was not opened for reading")
		}
		guard length >= 0 else { throw ModuleError("ERR_INVALID_ARGUMENT", "A length cannot be \(length)") }
		return try whileOpen { try file.read(upToCount: length) ?? Data() }
	}

	func write(_ data: Data) throws {
		guard mode != "r" else { throw ModuleError("ERR_FILE_MODE", "This file was not opened for writing") }
		try whileOpen { try file.write(contentsOf: data) }
	}

	func offset() throws -> Int { try whileOpen { Int(try file.offset()) } }

	func seek(_ offset: Int) throws {
		guard offset >= 0 else { throw ModuleError("ERR_INVALID_ARGUMENT", "An offset cannot be \(offset)") }
		try whileOpen { try file.seek(toOffset: UInt64(offset)) }
	}

	func size() throws -> Int {
		try whileOpen {
			var info = stat()
			guard fstat(file.fileDescriptor, &info) == 0 else {
				throw ModuleError("ERR_FILE_SYSTEM", String(cString: strerror(errno)))
			}
			return Int(info.st_size)
		}
	}

	func close() throws {
		lock.lock()
		defer { lock.unlock() }
		guard !closed else { return }
		closed = true
		try file.close()
	}

	override func onRelease() { try? close() }
}
