import Foundation
import Sveltynx

/// Tells the changes to a file, or that a folder changed, as `change` events. It watches only while
/// JavaScript listens, and tells changes once they stop for `debounce` milliseconds.
final class Watcher: SharedObject {
	private let url: URL
	private let isFolder: Bool
	private let debounce: Int
	private var source: DispatchSourceFileSystemObject?
	/// The change since the last event, and the flags that told it.
	private var pending: (type: String, flags: UInt)?
	private var telling: DispatchWorkItem?

	init(_ url: URL, debounce: Int) throws {
		var isFolder: ObjCBool = false
		guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isFolder) else {
			throw ModuleError("ERR_FILE_NOT_FOUND", "There is nothing at \(url.absoluteString)")
		}
		self.url = url
		self.isFolder = isFolder.boolValue
		self.debounce = debounce
		super.init()
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "change" else { return }
		// At once on the main thread, where JavaScript asks, so a write right after `watch()` is seen.
		if Thread.isMainThread {
			observed ? start() : stop()
		} else {
			DispatchQueue.main.async { observed ? self.start() : self.stop() }
		}
	}

	override func onRelease() {
		DispatchQueue.main.async { self.stop() }
	}

	private func start() {
		guard source == nil else { return }
		let descriptor = open(url.path, O_EVTONLY)
		guard descriptor >= 0 else { return }
		let source = DispatchSource.makeFileSystemObjectSource(
			fileDescriptor: descriptor, eventMask: [.write, .extend, .attrib, .delete, .rename], queue: .main)
		source.setEventHandler { [weak self, weak source] in
			guard let self, let source else { return }
			self.heard(source.data)
		}
		source.setCancelHandler { close(descriptor) }
		self.source = source
		source.resume()
	}

	private func stop() {
		source?.cancel()
		source = nil
		telling?.cancel()
		telling = nil
		pending = nil
	}

	private func heard(_ flags: DispatchSource.FileSystemEvent) {
		let type = flags.contains(.delete) ? "deleted" : flags.contains(.rename) ? "renamed" : "modified"
		// A deletion or a move is what is told, whatever came before.
		if pending == nil || type != "modified" { pending = (type, flags.rawValue) }
		telling?.cancel()
		let tell = DispatchWorkItem { [weak self] in self?.tell() }
		telling = tell
		DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(debounce), execute: tell)
	}

	private func tell() {
		guard let change = pending else { return }
		pending = nil
		emit(
			"change",
			[
				"type": change.type, "path": url.absoluteString, "isDirectory": isFolder,
				"nativeEventFlags": change.flags, "newPath": nil,
			] as [String: Any?])
		// The descriptor follows what was deleted or moved, so there is nothing more to watch.
		if change.type != "modified" { stop() }
	}
}
