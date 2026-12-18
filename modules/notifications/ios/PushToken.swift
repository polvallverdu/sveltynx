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

	/// A push with `content-available: 1` runs the tasks of `registerTaskAsync`, without a page if the
	/// app has none. iOS gives them about 30 s, and none after the user swiped the app away.
	func application(
		_ application: UIApplication, didReceiveRemoteNotification userInfo: [AnyHashable: Any],
		fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
	) {
		let tasks = Tasks.of(type: "remote-notification")
		guard !tasks.isEmpty else { return completionHandler(.noData) }
		var data: [String: Any] = [:]
		for (key, value) in userInfo where key as? String != "aps" { if let key = key as? String { data[key] = value } }
		data["dataString"] = (try? JSONSerialization.data(withJSONObject: data)).flatMap { String(data: $0, encoding: .utf8) }
		let aps = userInfo["aps"] as? [String: Any]
		let payload: [String: Any?] = ["notification": aps?["alert"] as? [String: Any], "data": data, "aps": aps]
		Task { @MainActor in
			var results: [UIBackgroundFetchResult] = []
			for task in tasks {
				let result = await Tasks.run(task.name, data: payload, timeout: 25)
				// The numbers of `BackgroundNotificationTaskResult` are iOS's own.
				let number = (result.value as? NSNumber)?.uintValue
				results.append(result.error != nil ? .failed : number.flatMap(UIBackgroundFetchResult.init) ?? .noData)
			}
			completionHandler(results.contains(.newData) ? .newData : results.contains(.failed) ? .failed : .noData)
		}
	}

	private func answer(_ result: Result<String, Error>) {
		let asked = waiting
		waiting = []
		asked.forEach { $0.resume(with: result) }
	}
}
