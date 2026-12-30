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

	/// Each listener that hears it gets the push, and iOS gets the best of their results.
	open func application(
		_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any],
		fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
	) {
		let selector = #selector(UIApplicationDelegate.application(_:didReceiveRemoteNotification:fetchCompletionHandler:))
		let hearing = Self.listeners.filter { $0.responds(to: selector) }
		guard !hearing.isEmpty else { return completionHandler(.noData) }
		let group = DispatchGroup()
		var results: [UIBackgroundFetchResult] = []
		for listener in hearing {
			group.enter()
			listener.application?(application, didReceiveRemoteNotification: userInfo) { result in
				DispatchQueue.main.async {
					results.append(result)
					group.leave()
				}
			}
		}
		group.notify(queue: .main) {
			completionHandler(results.contains(.newData) ? .newData : results.contains(.failed) ? .failed : .noData)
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
		addStringValue()
		let env = LynxEnv.sharedInstance()
		// The errors are shown by the app, in development.
		env.logBoxEnabled = false
		// Without it, what JavaScript says with `console` is not in the phone's log.
		if Settings.isDebug { InitLynxLog(true) }
		Http.install()
		PictureService.install()
	}

	/// Lynx 4.3.0 asks the name in `font-variation-settings: "wght" 700` for its `stringValue`. Numbers have that and
	/// strings do not, so an iPhone would end the app at that text. The Simulator does not show it, as a framework of
	/// Apple's gives it to strings there. Where they have it already, this changes nothing.
	private static func addStringValue() {
		let itself: @convention(block) (NSString) -> NSString = { $0 }
		class_addMethod(NSString.self, NSSelectorFromString("stringValue"), imp_implementationWithBlock(itself), "@@:")
	}
}
