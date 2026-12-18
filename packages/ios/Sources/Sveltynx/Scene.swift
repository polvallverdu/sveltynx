import UIKit

/// The window of the app. It opens the links the app is given, and keeps the screens for a restart.
@objc(SveltynxSceneDelegate)
open class SveltynxSceneDelegate: UIResponder, UIWindowSceneDelegate {
	public var window: UIWindow?
	private var controller: SveltynxViewController? { window?.rootViewController as? SveltynxViewController }

	open func scene(
		_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions
	) {
		guard let windowScene = scene as? UIWindowScene else { return }
		let link =
			connectionOptions.urlContexts.first(where: { !Self.isIncomingShare($0.url) })?.url.absoluteString
			?? connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb })?
			.webpageURL?.absoluteString
		let history = session.stateRestorationActivity?.userInfo?["history"] as? String
		// The quick action of the app's icon that started it. `@sveltynx/quick-actions` keeps it.
		if let item = connectionOptions.shortcutItem {
			NotificationCenter.default.post(name: Self.shortcutItem, object: item, userInfo: ["launch": true])
		}
		let window = UIWindow(windowScene: windowScene)
		window.rootViewController = SveltynxViewController(link: link, history: history)
		window.makeKeyAndVisible()
		self.window = window
	}

	open func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
		for context in contexts {
			if Self.isIncomingShare(context.url) {
				NotificationCenter.default.post(name: Notification.Name("SveltynxIncomingShare"), object: nil)
			} else {
				controller?.open(link: context.url.absoluteString)
			}
		}
	}

	private static func isIncomingShare(_ url: URL) -> Bool {
		url.host == "sveltynx-incoming-share" &&
			url.scheme == Bundle.main.object(forInfoDictionaryKey: "SveltynxShareAppScheme") as? String
	}

	/// Where quick actions go, for whichever module listens.
	public static let shortcutItem = Notification.Name("SveltynxShortcutItem")

	open func windowScene(
		_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem,
		completionHandler: @escaping (Bool) -> Void
	) {
		NotificationCenter.default.post(name: Self.shortcutItem, object: shortcutItem)
		completionHandler(true)
	}

	open func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
		if let url = userActivity.webpageURL { controller?.open(link: url.absoluteString) }
	}

	open func stateRestorationActivity(for scene: UIScene) -> NSUserActivity? {
		guard let history = controller?.history else { return nil }
		let activity = NSUserActivity(activityType: "dev.sveltynx.history")
		activity.userInfo = ["history": history]
		return activity
	}
}
