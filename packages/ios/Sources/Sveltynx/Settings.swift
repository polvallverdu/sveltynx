import Foundation

/// What `sveltynx ios` wrote into the app's Info.plist from `sveltynx.config.js`, and what the app's
/// own storage holds.
enum Settings {
	private static func info(_ key: String) -> String {
		(Bundle.main.object(forInfoDictionaryKey: key) as? String) ?? ""
	}

	/// The website that answers `load` and `fetch` in a released app.
	static var server: String { info("SveltynxServer") }

	static var taskServer: String {
		#if DEBUG
		return environment("SVELTYNX_DEV_SERVER") ?? "http://localhost:5173"
		#else
		return server
		#endif
	}

	#if DEBUG
	/// Where `sveltynx dev` serves the phone's bundle and the website. A simulator shares the
	/// computer's network, so `sveltynx ios` says which ports are in use when it opens the app.
	static var devBundle: String { environment("SVELTYNX_DEV_BUNDLE") ?? usualDevBundle }
	static var usualDevBundle: String { "http://localhost:8090" }
	private static func environment(_ name: String) -> String? {
		ProcessInfo.processInfo.environment[name].flatMap { $0.isEmpty ? nil : $0 }
	}
	#endif

	/// A debug build looks for `sveltynx dev` and shows what it says. A release build never does.
	static var isDebug: Bool {
		#if DEBUG
			return true
		#else
			return false
		#endif
	}
}

/// `localStorage`, kept in the app's private storage. Its other side is `local-storage.ts`.
enum Storage {
	private static let prefix = "sveltynx-storage:"
	private static let colorSchemeKey = "sveltynx-color-scheme"
	private static var defaults: UserDefaults { .standard }

	static var all: [String: String] {
		var items: [String: String] = [:]
		for (key, value) in defaults.dictionaryRepresentation() where key.hasPrefix(prefix) {
			if let text = value as? String { items[String(key.dropFirst(prefix.count))] = text }
		}
		return items
	}

	static func set(_ key: String, _ value: String) { defaults.set(value, forKey: prefix + key) }
	static func remove(_ key: String) { defaults.removeObject(forKey: prefix + key) }

	/// `light`, `dark` or `system`.
	static var colorScheme: String {
		get { defaults.string(forKey: colorSchemeKey) ?? "system" }
		set { defaults.set(newValue, forKey: colorSchemeKey) }
	}
}
