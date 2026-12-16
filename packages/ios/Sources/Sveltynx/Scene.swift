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
			connectionOptions.urlContexts.first?.url.absoluteString
			?? connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb })?
			.webpageURL?.absoluteString
		let history = session.stateRestorationActivity?.userInfo?["history"] as? String
		let window = UIWindow(windowScene: windowScene)
		window.rootViewController = SveltynxViewController(link: link, history: history)
		window.makeKeyAndVisible()
		self.window = window
	}

	open func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
		if let url = contexts.first?.url { controller?.open(link: url.absoluteString) }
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
