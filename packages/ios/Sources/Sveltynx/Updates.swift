import CryptoKit
import Foundation

/// A bundle, as `packages/cli/src/updates.ts` describes it. `files` has the SHA-256 of each.
struct Update: Codable {
	let id: String
	let createdAt: Int
	let files: [String: String]

	init(_ data: Data) throws {
		self = try JSONDecoder().decode(Update.self, from: data)
		// They become names of files.
		let hashes = files.values.allSatisfy(Self.isHash) && Self.isHash(id)
		let names = files.keys.allSatisfy { name in
			name.split(separator: "/", omittingEmptySubsequences: false).allSatisfy { !["", ".", ".."].contains($0) }
		}
		guard hashes, names else { throw UpdateError("The website's description of the update is broken") }
	}

	private static func isHash(_ text: String) -> Bool {
		text.utf8.count == 64 && text.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
	}
}

struct UpdateError: LocalizedError {
	let errorDescription: String?
	init(_ message: String) { errorDescription = message }
}

/// Newer bundles from the app's website. The app starts with the newest one that it has, and looks
/// for another after its first screen. One that does not get to its first screen is not used again.
final class Updates {
	/// Nil if `sveltynx.config.js` has no `updates` or no `server`, and in a debug app.
	static let shared: Updates? = {
		struct Built: Decodable { let runtime: [String: String] }
		guard !Settings.isDebug, !Settings.server.isEmpty,
			let data = try? Data(contentsOf: Assets.folder.appendingPathComponent(about)),
			let embedded = try? Update(data),
			let runtime = try? JSONDecoder().decode(Built.self, from: data).runtime["ios"]
		else { return nil }
		return Updates(embedded: embedded, runtimeVersion: runtime, address: Settings.server)
	}()

	/// What the last launches left: which bundle is next, and how it went. `app` is who they were of.
	private struct State: Codable {
		let app: String
		/// Nil is the one in the app itself, here and in `previous`.
		var next: String?
		var previous: String?
		/// The launches of `next` that did not get to a first screen. Nil after one that did.
		var tries: Int?
		var broken: [String] = []
	}

	/// `update` is nil for the bundle in the app itself.
	struct Found { let update: Update? }

	private static let about = "update.json"
	private let embedded: Update
	let runtimeVersion: String
	private let address: String
	/// Another installed app starts anew, also if only its native code changed.
	private let app: String
	private let root: URL
	private let stateFile: URL
	private let lock = NSRecursiveLock()
	private var state: State
	private var current: Update?
	private var didGoBack = false
	private var isLooking = false
	/// One download at a time.
	let downloads = DispatchQueue(label: "sveltynx-updates", qos: .utility)

	private init(embedded: Update, runtimeVersion: String, address: String) {
		self.embedded = embedded
		self.runtimeVersion = runtimeVersion
		self.address = address
		app = "\(runtimeVersion) \(embedded.createdAt) \(embedded.id)"
		root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
			.appendingPathComponent("sveltynx-updates", isDirectory: true)
		stateFile = root.appendingPathComponent("state.json")
		let saved = (try? Data(contentsOf: stateFile)).flatMap { try? JSONDecoder().decode(State.self, from: $0) }
		state = saved.flatMap { [app] in $0.app == app ? $0 : nil } ?? State(app: app)
	}

	private func locked<Result>(_ body: () throws -> Result) rethrows -> Result {
		lock.lock()
		defer { lock.unlock() }
		return try body()
	}

	/// The one on the screen. Nil is the app's own.
	var running: Update? { locked { current } }
	/// An update failed in this launch, so the app went back to the one before.
	var wentBack: Bool { locked { didGoBack } }
	var shown: Update { running ?? embedded }

	// MARK: Launches

	/// Chooses what to show. Each call is a launch.
	func launch() {
		locked {
			if let tries = state.tries, tries >= 2 { giveUp() }
			current = state.next.flatMap(read)
			if current == nil, state.next != nil { state = State(app: app) } else { state.tries = state.tries.map { $0 + 1 } }
			if state.next != nil || FileManager.default.fileExists(atPath: stateFile.path) { save() }
		}
	}

	/// The launch got to its first screen.
	func succeeded() {
		locked {
			guard state.tries != nil, current?.id == state.next else { return }
			state.tries = nil
			state.previous = nil
			save()
		}
	}

	/// The launch did not. Returns whether there is another bundle to show instead.
	func failed(_ reason: String) -> Bool {
		locked {
			// One that worked before stays, as the one before it may not understand what it saved since.
			guard let broken = current, broken.id == state.next, state.tries != nil else { return false }
			NSLog("[sveltynx] The update %@ did not start, so the app uses the one before. %@", broken.id, reason)
			giveUp()
			save()
			return true
		}
	}

	private func giveUp() {
		if let next = state.next { state.broken.append(next) }
		state.next = state.previous
		state.previous = nil
		state.tries = nil
		didGoBack = true
	}

	/// A file of the bundle on the screen, if the app itself does not have it.
	func file(_ name: String) -> URL? {
		guard let update = running, update.files[name] != nil, !isEmbedded(update, name) else { return nil }
		return folder(update.id).appendingPathComponent(name)
	}

	/// A file of the bundle that background tasks run: the one on the screen, else the last one that
	/// got to a first screen. A task's launch is no try of an update.
	func fileForTasks(_ name: String) -> URL? {
		locked {
			let id = current?.id ?? (state.tries == nil ? state.next : state.previous)
			guard let update = id.flatMap(read), update.files[name] != nil, !isEmbedded(update, name) else { return nil }
			return folder(update.id).appendingPathComponent(name)
		}
	}

	// MARK: The website

	/// Once for each start of the app, and not before the first screen, which it would slow down.
	func lookOnce() {
		let isFirst = locked {
			defer { isLooking = true }
			return !isLooking
		}
		guard isFirst else { return }
		downloads.async {
			do { _ = try self.fetch() } catch { NSLog("[sveltynx] No update: %@", error.localizedDescription) }
		}
	}

	/// What the website has for this app, or nil if that is on the screen already.
	func check() throws -> Found? {
		guard let found = try look(), found.update?.id != running?.id else { return nil }
		return found
	}

	private func look() throws -> Found? {
		let url = "\(address)/_app/sveltynx/ios-\(runtimeVersion).json"
		let (status, body) = try Http.shared.get(url, headers: ["cache-control": "no-cache"])
		// The website has no bundle for this native code.
		if status == 404 { return nil }
		guard status == 200 else { throw UpdateError("\(url) answered \(status)") }
		let update = try Update(body)
		// After the website went back to an old version, the app's own is the nearest to it.
		let found = Found(update: update.createdAt > embedded.createdAt && update.id != embedded.id ? update : nil)
		let isBroken = locked { found.update.map { state.broken.contains($0.id) } ?? false }
		return isBroken ? nil : found
	}

	/// Gets what the website has ready for the next launch. Nil if that is on the screen already.
	/// Only on the queue `downloads`.
	func fetch() throws -> Found? {
		clean()
		guard let found = try look() else { return nil }
		let id = found.update?.id
		if let update = found.update, read(update.id) == nil { try download(update) }
		return locked {
			if id != state.next {
				if state.tries == nil { state.previous = state.next }
				state.next = id
				// The app's own, and the one on the screen, have shown that they start.
				state.tries = id == nil || id == current?.id ? nil : 0
				save()
			}
			return id == current?.id ? nil : found
		}
	}

	private func download(_ update: Update) throws {
		let files = FileManager.default
		let part = root.appendingPathComponent("\(update.id).part", isDirectory: true)
		try makeRoot()
		for (name, hash) in update.files where !isEmbedded(update, name) {
			try autoreleasepool {
				let target = part.appendingPathComponent(name)
				try files.createDirectory(at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
				if running?.files[name] == hash, let old = file(name), let data = try? Data(contentsOf: old), digest(data) == hash {
					return try write(data, to: target)
				}
				let url = "\(address)/_app/sveltynx/files/\(hash)"
				let (status, body) = try Http.shared.get(url)
				guard status == 200 else { throw UpdateError("\(url) answered \(status)") }
				guard digest(body) == hash else { throw UpdateError("\(url) is not the file that it should be") }
				try write(body, to: target)
			}
		}
		try files.createDirectory(at: part, withIntermediateDirectories: true)
		try write(JSONEncoder().encode(update), to: part.appendingPathComponent(Self.about))
		let target = folder(update.id)
		try? files.removeItem(at: target)
		try files.moveItem(at: part, to: target)
	}

	/// On the disk when it returns, so that a phone that turns off has no update with empty files.
	private func write(_ data: Data, to file: URL) throws {
		try data.write(to: file)
		let handle = try FileHandle(forWritingTo: file)
		defer { try? handle.close() }
		try handle.synchronize()
	}

	private func digest(_ data: Data) -> String {
		SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
	}

	// MARK: The disk

	/// Deletes the updates that no launch needs any more.
	private func clean() {
		let needed = locked { [state.next, state.previous, current?.id] }
		let found = try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: [.isDirectoryKey])
		for item in found ?? [] where !needed.contains(item.lastPathComponent) {
			if (try? item.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true {
				try? FileManager.default.removeItem(at: item)
			}
		}
	}

	private func isEmbedded(_ update: Update, _ name: String) -> Bool { embedded.files[name] == update.files[name] }

	private func folder(_ id: String) -> URL { root.appendingPathComponent(id, isDirectory: true) }

	private func read(_ id: String) -> Update? {
		(try? Data(contentsOf: folder(id).appendingPathComponent(Self.about))).flatMap { try? Update($0) }
	}

	private func makeRoot() throws {
		try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
		// A phone that gets this backup takes them from the website again.
		var values = URLResourceValues()
		values.isExcludedFromBackup = true
		var folder = root
		try folder.setResourceValues(values)
	}

	private func save() {
		do {
			try makeRoot()
			// A phone that turns off in the middle leaves the old one.
			try JSONEncoder().encode(state).write(to: stateFile, options: .atomic)
		} catch {
			NSLog("[sveltynx] The state of the updates was not saved: %@", error.localizedDescription)
		}
	}
}

/// What `@sveltynx/updates` calls.
final class UpdatesModule: NativeModule {
	override func define() {
		function("about") { _ in
			let updates = Updates.shared
			let shown = updates?.shown
			return [
				"isEnabled": updates != nil,
				"updateId": shown?.id,
				"createdAt": shown?.createdAt,
				"runtimeVersion": updates?.runtimeVersion,
				"isEmbeddedLaunch": updates?.running == nil,
				"isEmergencyLaunch": updates?.wentBack == true,
			] as [String: Any?]
		}
		asyncFunction("check", on: { _ in .global(qos: .userInitiated) }) { _ in try Self.describe(Self.need().check()) }
		asyncFunction("fetch", on: { _ in try Self.need().downloads }) { _ in try Self.describe(Self.need().fetch()) }
		function("reload") { [weak self] _ in
			self?.host?.controller?.reload()
			return nil
		}
	}

	private static func need() throws -> Updates {
		guard let updates = Updates.shared else {
			throw ModuleError(
				"ERR_UPDATES_DISABLED",
				"Only the released app has updates, and only with \"updates\" and \"server\" in sveltynx.config.js")
		}
		return updates
	}

	private static func describe(_ found: Updates.Found?) -> [String: Any?]? {
		found.map { ["id": $0.update?.id, "createdAt": $0.update?.createdAt] }
	}
}
