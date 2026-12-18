import Sveltynx
import UIKit

/// iOS's own pictures, by the names of expo-quick-actions.
private let iconTypes: [String: UIApplicationShortcutIcon.IconType] = [
	"compose": .compose, "play": .play, "pause": .pause, "add": .add, "location": .location, "search": .search,
	"share": .share, "prohibit": .prohibit, "contact": .contact, "home": .home, "markLocation": .markLocation,
	"favorite": .favorite, "love": .love, "cloud": .cloud, "invitation": .invitation, "confirmation": .confirmation,
	"mail": .mail, "message": .message, "date": .date, "time": .time, "capturePhoto": .capturePhoto,
	"captureVideo": .captureVideo, "task": .task, "taskCompleted": .taskCompleted, "alarm": .alarm,
	"bookmark": .bookmark, "shuffle": .shuffle, "audio": .audio, "update": .update,
]

private func icon(_ name: String?) -> UIApplicationShortcutIcon? {
	guard let name, !name.isEmpty else { return nil }
	if name.hasPrefix("symbol:") { return UIApplicationShortcutIcon(systemImageName: String(name.dropFirst(7))) }
	if name.hasPrefix("asset:") { return UIApplicationShortcutIcon(templateImageName: String(name.dropFirst(6))) }
	if let type = iconTypes[name] { return UIApplicationShortcutIcon(type: type) }
	return UIApplicationShortcutIcon(templateImageName: name)
}

/// The action as JavaScript gets it. iOS does not give the icon back.
private func action(_ item: UIApplicationShortcutItem) -> [String: Any?] {
	[
		"id": item.type,
		"title": item.localizedTitle,
		"subtitle": item.localizedSubtitle,
		"icon": nil,
		"params": item.userInfo as [String: Any]?,
	]
}

/// expo-quick-actions: the menu of the app's icon.
final class QuickActionsModule: NativeModule {
	/// The action that started the app. Both are used on the main thread only.
	private static var launch: UIApplicationShortcutItem?
	private static let live = NSHashTable<QuickActionsModule>.weakObjects()

	/// The scene gets the action before any page is there.
	@MainActor override class func onLaunch() {
		NotificationCenter.default.addObserver(forName: SveltynxSceneDelegate.shortcutItem, object: nil, queue: .main) {
			note in
			guard let item = note.object as? UIApplicationShortcutItem else { return }
			if note.userInfo?["launch"] as? Bool == true {
				launch = item
			} else {
				for module in live.allObjects { module.emit("quickAction", action(item)) }
			}
		}
	}

	override func define() {
		DispatchQueue.main.async { Self.live.add(self) }
		function("initial") { _ in Self.launch.map(action) }
		function("maxCount") { _ in 4 }
		asyncFunction("isSupported") { _ in true }
		asyncFunction("setItems") { args in
			let items = try args.list(0)
			var shortcuts: [UIApplicationShortcutItem] = []
			for index in 0..<items.count {
				let item = try items.options(index)
				// A property list holds no null.
				let params = try item.options("params")
				var info: [String: NSSecureCoding] = [:]
				for key in params.keys {
					if let value = params[key] as? NSSecureCoding, !(value is NSNull) { info[key] = value }
				}
				shortcuts.append(
					UIApplicationShortcutItem(
						type: try item.string("id"), localizedTitle: try item.string("title"),
						localizedSubtitle: try item.stringOrNil("subtitle"), icon: icon(try item.stringOrNil("icon")),
						userInfo: info.isEmpty ? nil : info
					)
				)
			}
			await MainActor.run { UIApplication.shared.shortcutItems = shortcuts }
			return nil
		}
		asyncFunction("isPinShortcutSupported") { _ in false }
		asyncFunction("requestPinShortcut") { _ in
			throw ModuleError(
				"ERR_UNAVAILABLE",
				"iOS has no shortcuts that an app puts on the home screen. The Shortcuts app can open the app's links"
			)
		}
	}
}
