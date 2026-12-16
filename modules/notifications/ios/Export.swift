import Foundation
import UserNotifications

/// The key of `data` in a notification of the app. It is JSON, as iOS cannot keep every value of it.
let dataKey = "sveltynx.data"
let imageIdentifier = "sveltynx.image"

/// Makes iOS's notifications what `types.ts` says.
enum Export {
	static func response(_ response: UNNotificationResponse) -> [String: Any?] {
		let action = response.actionIdentifier
		var exported: [String: Any?] = [
			"actionIdentifier": action == UNNotificationDefaultActionIdentifier
				? "expo.modules.notifications.actions.DEFAULT" : action,
			"notification": notification(response.notification),
		]
		if let text = (response as? UNTextInputNotificationResponse)?.userText { exported["userText"] = text }
		return exported
	}

	static func notification(_ notification: UNNotification) -> [String: Any?] {
		["request": request(notification.request), "date": notification.date.timeIntervalSince1970 * 1000]
	}

	static func request(_ request: UNNotificationRequest) -> [String: Any?] {
		["identifier": request.identifier, "content": content(request), "trigger": trigger(request)]
	}

	private static func content(_ request: UNNotificationRequest) -> [String: Any?] {
		let content = request.content
		let text = { (value: String) -> String? in value.isEmpty ? nil : value }
		var exported: [String: Any?] = [
			"title": text(content.title),
			"subtitle": text(content.subtitle),
			"body": text(content.body),
			"badge": content.badge,
			"sound": sound(content.sound),
			"launchImageName": text(content.launchImageName),
			"categoryIdentifier": text(content.categoryIdentifier),
			"threadIdentifier": text(content.threadIdentifier),
			"image": content.attachments.first { $0.identifier == imageIdentifier }?.url.absoluteString,
			"attachments": content.attachments.filter { $0.identifier != imageIdentifier }.map {
				["identifier": $0.identifier, "url": $0.url.absoluteString, "type": $0.type]
			},
			"interruptionLevel": interruptionLevel(content.interruptionLevel),
			"dataString": data(request),
		]
		if let target = content.targetContentIdentifier { exported["targetContentIdentifier"] = target }
		return exported
	}

	/// Expo's service puts the data of a notification under `body`, and other servers can do the same.
	/// All of what the server sent is in the trigger's `payload`.
	private static func data(_ request: UNNotificationRequest) -> String? {
		let info = request.content.userInfo
		guard request.trigger is UNPushNotificationTrigger else { return info[dataKey] as? String }
		guard let body = info["body"] as? [String: Any],
			let json = try? JSONSerialization.data(withJSONObject: body)
		else { return nil }
		return String(data: json, encoding: .utf8)
	}

	private static func trigger(_ request: UNNotificationRequest) -> [String: Any?]? {
		switch request.trigger {
		case nil: return nil
		case is UNPushNotificationTrigger:
			return ["type": "push", "payload": request.content.userInfo as? [String: Any]]
		case let trigger as UNTimeIntervalNotificationTrigger:
			return ["type": "timeInterval", "repeats": trigger.repeats, "seconds": trigger.timeInterval]
		case let trigger as UNCalendarNotificationTrigger:
			return [
				"type": "calendar", "repeats": trigger.repeats, "dateComponents": components(trigger.dateComponents),
			]
		default: return ["type": "unknown"]
		}
	}

	private static func components(_ date: DateComponents) -> [String: Any?] {
		let parts: [(String, Calendar.Component)] = [
			("era", .era), ("year", .year), ("month", .month), ("day", .day), ("hour", .hour), ("minute", .minute),
			("second", .second), ("weekday", .weekday), ("weekdayOrdinal", .weekdayOrdinal), ("quarter", .quarter),
			("weekOfMonth", .weekOfMonth), ("weekOfYear", .weekOfYear), ("yearForWeekOfYear", .yearForWeekOfYear),
			("nanosecond", .nanosecond),
		]
		var exported: [String: Any?] = ["isLeapMonth": date.isLeapMonth ?? false]
		for (name, part) in parts { if let value = date.value(for: part) { exported[name] = value } }
		if let zone = date.timeZone { exported["timeZone"] = zone.identifier }
		return exported
	}

	private static func sound(_ sound: UNNotificationSound?) -> String? {
		guard let sound else { return nil }
		if sound == .default { return "default" }
		if sound == .defaultCritical { return "defaultCritical" }
		if #available(iOS 15.2, *), sound == .defaultRingtone { return "defaultRingtone" }
		return "custom"
	}

	private static func interruptionLevel(_ level: UNNotificationInterruptionLevel) -> String {
		switch level {
		case .passive: return "passive"
		case .timeSensitive: return "timeSensitive"
		case .critical: return "critical"
		default: return "active"
		}
	}

	static func category(_ category: UNNotificationCategory) -> [String: Any?] {
		[
			"identifier": category.identifier,
			"actions": category.actions.map { action -> [String: Any?] in
				var exported: [String: Any?] = [
					"identifier": action.identifier,
					"buttonTitle": action.title,
					"options": [
						"isDestructive": action.options.contains(.destructive),
						"isAuthenticationRequired": action.options.contains(.authenticationRequired),
						"opensAppToForeground": action.options.contains(.foreground),
					],
				]
				if let field = action as? UNTextInputNotificationAction {
					exported["textInput"] = [
						"submitButtonTitle": field.textInputButtonTitle, "placeholder": field.textInputPlaceholder,
					]
				}
				return exported
			},
			"options": [
				"previewPlaceholder": category.hiddenPreviewsBodyPlaceholder,
				"intentIdentifiers": category.intentIdentifiers,
				"categorySummaryFormat": category.categorySummaryFormat,
				"customDismissAction": category.options.contains(.customDismissAction),
				"allowInCarPlay": category.options.contains(.allowInCarPlay),
				"showTitle": category.options.contains(.hiddenPreviewsShowTitle),
				"showSubtitle": category.options.contains(.hiddenPreviewsShowSubtitle),
			] as [String: Any?],
		]
	}
}
