import Foundation
import Sveltynx
import UserNotifications

/// What came for the app. It is there from the start of the app to its end, so a tap that started the
/// app is still here when its page is, and when the page loads again. Everything is on the main
/// thread, as iOS calls it there.
final class Inbox: NSObject, UNUserNotificationCenterDelegate {
	static let shared = Inbox()

	weak var module: NotificationsModule?
	private(set) var last: [String: Any?]?
	private var unheard: [[String: Any?]] = []
	private var questions: [String: (notification: UNNotification, answer: (UNNotificationPresentationOptions) -> Void)] = [:]

	// MARK: What came

	func userNotificationCenter(
		_ center: UNUserNotificationCenter, willPresent notification: UNNotification,
		withCompletionHandler answer: @escaping (UNNotificationPresentationOptions) -> Void
	) {
		// The page has not loaded, or the app's JavaScript does not use the module.
		guard let module else { return answer(.all) }
		module.emit("received", Export.notification(notification))
		guard module.hasHandler else { return answer([]) }
		let id = notification.request.identifier
		// Another one with its name takes its place, also while it waits.
		questions.removeValue(forKey: id)?.answer([])
		questions[id] = (notification, answer)
		module.emit("handle", ["id": id, "notification": Export.notification(notification)] as [String: Any?])
		DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
			guard let self, self.questions[id]?.notification === notification else { return }
			self.decide(id, .all)
			self.module?.emit(
				"handleTimeout", ["id": id, "notification": Export.notification(notification)] as [String: Any?])
		}
	}

	/// What the handler said. Returns false if it was too late.
	@discardableResult
	func decide(_ id: String, _ options: UNNotificationPresentationOptions) -> Bool {
		guard let question = questions.removeValue(forKey: id) else { return false }
		question.answer(options)
		return true
	}

	/// The page is gone, and nobody answers any more.
	func leave(_ gone: NotificationsModule) {
		if module === gone { module = nil }
		for id in Array(questions.keys) { decide(id, .all) }
	}

	// MARK: What the user tapped

	func userNotificationCenter(
		_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse,
		withCompletionHandler done: @escaping () -> Void
	) {
		let exported = Export.response(response)
		last = exported
		if let module, module.hearsResponses {
			module.emit("response", exported)
		} else {
			unheard.append(exported)
		}
		done()
	}

	/// The first listener gets what came before it.
	func takeUnheard() -> [[String: Any?]] {
		defer { unheard = [] }
		return unheard
	}

	func clear() {
		last = nil
		unheard = []
	}
}

extension UNNotificationPresentationOptions {
	static let all: UNNotificationPresentationOptions = [.banner, .list, .sound, .badge]
}
