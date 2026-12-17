import Sveltynx
import UIKit

/// Asks for the token of Apple's push service. Only the app's delegate hears the answer.
@MainActor
final class PushToken: NSObject, UIApplicationDelegate {
	static let shared = PushToken()

	private var waiting: [CheckedContinuation<String, Error>] = []

	func get() async throws -> String {
		try await withCheckedThrowingContinuation { asked in
			waiting.append(asked)
			// iOS answers each time, also if it has the token already.
			UIApplication.shared.registerForRemoteNotifications()
		}
	}

	func application(
		_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
	) {
		let token = deviceToken.map { String(format: "%02x", $0) }.joined()
		answer(.success(token))
		Inbox.shared.module?.emit("token", token)
	}

	func application(
		_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error
	) {
		answer(.failure(ModuleError("ERR_PUSH_TOKEN", error.localizedDescription)))
	}

	private func answer(_ result: Result<String, Error>) {
		let asked = waiting
		waiting = []
		asked.forEach { $0.resume(with: result) }
	}
}
