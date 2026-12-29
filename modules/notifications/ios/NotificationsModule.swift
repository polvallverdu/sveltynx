import Foundation
import Sveltynx
import UIKit
import UserNotifications

final class NotificationsModule: NativeModule {
	private(set) var hasHandler = false
	private(set) var hearsResponses = false

	/// iOS gives the tap that started the app only to a delegate that is there before the app is ready.
	override class func onLaunch() {
		UNUserNotificationCenter.current().delegate = Inbox.shared
		SveltynxAppDelegate.listeners.append(PushToken.shared)
	}

	override func define() {
		let center = UNUserNotificationCenter.current()

		asyncFunction("getPermissions") { _ in await Self.permission() }
		asyncFunction("requestPermissions") { args in
			do {
				_ = try await center.requestAuthorization(options: Self.authorization(args.options(0)))
			} catch let error as UNError where error.code == .notificationsNotAllowed {
				// It is in the answer.
			}
			return await Self.permission()
		}

		asyncFunction("schedule") { args in
			let id = try args.stringOrNil(0) ?? UUID().uuidString
			let content = try Import.content(args.options(1))
			let options = args[2] == nil ? nil : try args.options(2)
			if let options, try Import.isPast(options) {
				center.removePendingNotificationRequests(withIdentifiers: [id])
				return id
			}
			let trigger = try options.flatMap(Import.trigger)
			do {
				try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
			} catch {
				throw Import.failed(error.localizedDescription)
			}
			return id
		}
		asyncFunction("nextDate") { args in
			let options = try args.options(0)
			if try Import.isPast(options) { return nil }
			let next: Date?
			switch try Import.trigger(options) {
			case let trigger as UNCalendarNotificationTrigger: next = trigger.nextTriggerDate()
			case let trigger as UNTimeIntervalNotificationTrigger: next = trigger.nextTriggerDate()
			default: next = nil
			}
			return next.map { $0.timeIntervalSince1970 * 1000 }
		}
		asyncFunction("scheduled") { _ in await center.pendingNotificationRequests().map(Export.request) }
		asyncFunction("cancel") { args in
			center.removePendingNotificationRequests(withIdentifiers: [try args.string(0)])
			return nil
		}
		asyncFunction("cancelAll") { _ in
			center.removeAllPendingNotificationRequests()
			return nil
		}

		asyncFunction("presented") { _ in await center.deliveredNotifications().map(Export.notification) }
		asyncFunction("dismiss") { args in
			center.removeDeliveredNotifications(withIdentifiers: [try args.string(0)])
			return nil
		}
		asyncFunction("dismissAll") { _ in
			center.removeAllDeliveredNotifications()
			return nil
		}
		asyncFunction("handle") { args in
			let (id, options) = (try args.string(0), try Import.behavior(args.options(1)))
			guard await MainActor.run(body: { Inbox.shared.decide(id, options) }) else {
				throw ModuleError("ERR_NOTIFICATION_HANDLED", "The notification \(id) was handled already")
			}
			return nil
		}

		asyncFunction("getBadge") { _ in await MainActor.run { UIApplication.shared.applicationIconBadgeNumber } }
		asyncFunction("setBadge") { args in
			let count = try args.int(0)
			guard await center.notificationSettings().badgeSetting == .enabled else { return false }
			if #available(iOS 16.0, *) {
				try await center.setBadgeCount(count)
			} else {
				await MainActor.run { UIApplication.shared.applicationIconBadgeNumber = count }
			}
			return true
		}

		asyncFunction("categories") { _ in await center.notificationCategories().map(Export.category) }
		asyncFunction("setCategory") { args in
			let category = try Import.category(args.string(0), args.list(1), args.options(2))
			return await Self.categories.change { all in
				all = all.filter { $0.identifier != category.identifier }
				all.insert(category)
				return Export.category(category)
			}
		}
		asyncFunction("deleteCategory") { args in
			let id = try args.string(0)
			return await Self.categories.change { all in
				let count = all.count
				all = all.filter { $0.identifier != id }
				return all.count < count
			}
		}

		asyncFunction("registerTask") { args in
			Tasks.register(try args.string(0), type: "remote-notification", options: [:])
			return nil
		}
		asyncFunction("unregisterTask") { args in
			let name = try args.string(0)
			await MainActor.run { Tasks.unregister(name) }
			return nil
		}
		asyncFunction("pushToken") { _ in try await PushToken.shared.get() }
		asyncFunction("unregister") { _ in
			await MainActor.run { UIApplication.shared.unregisterForRemoteNotifications() }
			return nil
		}

		function("lastResponse") { _ in Inbox.shared.last }
		function("clearResponse") { _ in
			Inbox.shared.clear()
			return nil
		}
	}

	override func onObserve(_ event: String, observed: Bool) {
		// The inbox is the page's, also while a task runs. A task has no handler and hears of no taps.
		guard !isInBackgroundTask else { return }
		Inbox.shared.module = self
		switch event {
		case "handle": hasHandler = observed
		case "response":
			hearsResponses = observed
			if observed { Inbox.shared.takeUnheard().forEach { emit("response", $0) } }
		default: break
		}
	}

	override func onDestroy() {
		if !isInBackgroundTask { Inbox.shared.leave(self) }
	}

	private static let categories = Categories()

	private static func authorization(_ options: Options) throws -> UNAuthorizationOptions {
		let names: [(String, UNAuthorizationOptions)] = [
			("allowAlert", .alert), ("allowBadge", .badge), ("allowSound", .sound), ("allowDisplayInCarPlay", .carPlay),
			("allowCriticalAlerts", .criticalAlert), ("provideAppNotificationSettings", .providesAppNotificationSettings),
			("allowProvisional", .provisional),
		]
		return try names.reduce(into: []) { all, name in
			if try options.boolOrNil(name.0) == true { all.insert(name.1) }
		}
	}

	private static func permission() async -> [String: Any?] {
		let settings = await UNUserNotificationCenter.current().notificationSettings()
		let status: String
		switch settings.authorizationStatus {
		case .authorized: status = "granted"
		case .denied: status = "denied"
		// Also the quiet ones that nobody was asked for. `ios.status` tells them apart, as in Expo.
		default: status = "undetermined"
		}
		let allows = { (setting: UNNotificationSetting) -> Bool? in
			setting == .notSupported ? nil : setting == .enabled
		}
		let previews: Int
		switch settings.showPreviewsSetting {
		case .always: previews = 1
		case .whenAuthenticated: previews = 2
		default: previews = 0
		}
		let details: [String: Any?] = [
			"status": settings.authorizationStatus.rawValue,
			"allowsDisplayInNotificationCenter": allows(settings.notificationCenterSetting),
			"allowsDisplayOnLockScreen": allows(settings.lockScreenSetting),
			"allowsDisplayInCarPlay": allows(settings.carPlaySetting),
			"allowsAlert": allows(settings.alertSetting),
			"allowsBadge": allows(settings.badgeSetting),
			"allowsSound": allows(settings.soundSetting),
			"allowsCriticalAlerts": allows(settings.criticalAlertSetting),
			"alertStyle": settings.alertStyle.rawValue,
			"allowsPreviews": previews,
			"providesAppNotificationSettings": settings.providesAppNotificationSettings,
			"allowsAnnouncements": allows(settings.announcementSetting),
		]
		var response: [String: Any?] = permissionResponse(status)
		response["ios"] = details
		return response
	}
}

/// iOS takes all the categories at once, so two changes must not overlap.
private actor Categories {
	private var known: Set<UNNotificationCategory>?

	func change<Result>(_ body: (inout Set<UNNotificationCategory>) -> Result) async -> Result {
		let center = UNUserNotificationCenter.current()
		if known == nil {
			let found = await center.notificationCategories()
			// Another change can have come while this one waited.
			if known == nil { known = found }
		}
		var all = known ?? []
		let result = body(&all)
		known = all
		center.setNotificationCategories(all)
		return result
	}
}
