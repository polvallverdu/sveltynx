import Lynx
import LynxServiceAPI
import UIKit

/// The app's delegate. An app has one file: `@main final class App: SveltynxAppDelegate {}`.
open class SveltynxAppDelegate: UIResponder, UIApplicationDelegate {
	/// What else hears the calls below, which iOS gives only to the app's delegate. A module adds
	/// itself in `onLaunch`.
	public static var listeners: [UIApplicationDelegate] = []

	open func application(
		_ application: UIApplication,
		didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
	) -> Bool {
		Runtime.start()
		ModuleHost.launch()
		return true
	}

	open func application(
		_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
	) {
		for listener in Self.listeners {
			listener.application?(application, didRegisterForRemoteNotificationsWithDeviceToken: deviceToken)
		}
	}

	open func application(
		_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error
	) {
		for listener in Self.listeners {
			listener.application?(application, didFailToRegisterForRemoteNotificationsWithError: error)
		}
	}

	open func application(
		_ application: UIApplication,
		configurationForConnecting session: UISceneSession,
		options: UIScene.ConnectionOptions
	) -> UISceneConfiguration {
		let configuration = UISceneConfiguration(name: nil, sessionRole: session.role)
		configuration.delegateClass = SveltynxSceneDelegate.self
		return configuration
	}
}

enum Runtime {
	private static var started = false

	/// Starts Lynx once, and gives it the app's network and pictures.
	static func start() {
		guard !started else { return }
		started = true
		let env = LynxEnv.sharedInstance()
		// The errors are shown by the app, in development.
		env.logBoxEnabled = false
		// Without it, what JavaScript says with `console` is not in the phone's log.
		if Settings.isDebug { InitLynxLog(true) }
		Http.install()
		PictureService.install()
	}
}
