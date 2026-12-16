import Lynx
import LynxServiceAPI
import UIKit

/// The app's delegate. An app has one file: `@main final class App: SveltynxAppDelegate {}`.
open class SveltynxAppDelegate: UIResponder, UIApplicationDelegate {
	open func application(
		_ application: UIApplication,
		didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
	) -> Bool {
		Runtime.start()
		return true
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

	/// Starts Lynx once, and puts the app's network in the place of Lynx's.
	static func start() {
		guard !started else { return }
		started = true
		let env = LynxEnv.sharedInstance()
		// The errors are shown by the app, in development.
		env.logBoxEnabled = false
		// Without it, what JavaScript says with `console` is not in the phone's log.
		if Settings.isDebug { InitLynxLog(true) }
		Http.install()
	}
}
