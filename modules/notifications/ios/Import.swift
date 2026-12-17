import Foundation
import Sveltynx
import UserNotifications

/// Makes what `types.ts` says iOS's own.
enum Import {
	static func failed(_ message: String) -> ModuleError {
		ModuleError("ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE", "Failed to schedule the notification. \(message)")
	}

	static func behavior(_ options: Options) throws -> UNNotificationPresentationOptions {
		var behavior: UNNotificationPresentationOptions = []
		let isAlert = try options.boolOrNil("shouldShowAlert") ?? false
		if try isAlert || options.boolOrNil("shouldShowBanner") ?? false { behavior.insert(.banner) }
		if try isAlert || options.boolOrNil("shouldShowList") ?? false { behavior.insert(.list) }
		if try options.boolOrNil("shouldPlaySound") ?? false { behavior.insert(.sound) }
		if try options.boolOrNil("shouldSetBadge") ?? false { behavior.insert(.badge) }
		return behavior
	}

	static func content(_ options: Options) throws -> UNNotificationContent {
		let content = UNMutableNotificationContent()
		if let title = try options.stringOrNil("title") { content.title = title }
		if let subtitle = try options.stringOrNil("subtitle") { content.subtitle = subtitle }
		if let body = try options.stringOrNil("body") { content.body = body }
		if let badge = try options.intOrNil("badge") { content.badge = NSNumber(value: badge) }
		if let name = try options.stringOrNil("launchImageName") { content.launchImageName = name }
		if let category = try options.stringOrNil("categoryIdentifier") { content.categoryIdentifier = category }
		if let thread = try options.stringOrNil("threadIdentifier") { content.threadIdentifier = thread }
		if let data = try options.stringOrNil("dataString") { content.userInfo = [dataKey: data] }
		content.sound = sound(options["sound"])
		switch try options.stringOrNil("interruptionLevel") {
		case "passive": content.interruptionLevel = .passive
		case "timeSensitive": content.interruptionLevel = .timeSensitive
		case "critical": content.interruptionLevel = .critical
		default: content.interruptionLevel = .active
		}
		if let image = try options.stringOrNil("image") {
			content.attachments.append(try attachment(image, imageIdentifier, nil))
		}
		if let list = try options.listOrNil("attachments") {
			for index in 0..<list.count {
				let item = try list.options(index)
				content.attachments.append(
					try attachment(item.string("url"), item.stringOrNil("identifier") ?? "", item))
			}
		}
		return content
	}

	private static func sound(_ value: Any?) -> UNNotificationSound? {
		switch value {
		case let name as String:
			switch name {
			case "default": return .default
			case "defaultCritical": return .defaultCritical
			case "defaultRingtone":
				if #available(iOS 15.2, *) { return .defaultRingtone }
				return .default
			default: return UNNotificationSound(named: UNNotificationSoundName(name))
			}
		case let isOn as NSNumber: return isOn.boolValue ? .default : nil
		default: return .default
		}
	}

	/// iOS moves the file to a place of its own, so it gets a copy.
	private static func attachment(
		_ address: String, _ id: String, _ options: Options?
	) throws -> UNNotificationAttachment {
		guard let url = URL(string: address), url.isFileURL else {
			throw failed("A picture has to be a file in the phone, and is \(address)")
		}
		var settings: [String: Any] = [:]
		if let hint = try options?.stringOrNil("typeHint") {
			settings[UNNotificationAttachmentOptionsTypeHintKey] = hint
		}
		if let hidden = try options?.boolOrNil("hideThumbnail") {
			settings[UNNotificationAttachmentOptionsThumbnailHiddenKey] = hidden
		}
		if let time = try options?.doubleOrNil("thumbnailTime") {
			settings[UNNotificationAttachmentOptionsThumbnailTimeKey] = time
		}
		if let area = options?["thumbnailClipArea"] as? Options {
			let rect = CGRect(
				x: try area.double("x"), y: try area.double("y"),
				width: try area.double("width"), height: try area.double("height"))
			settings[UNNotificationAttachmentOptionsThumbnailClippingRectKey] = rect.dictionaryRepresentation
		}
		let copy = FileManager.default.temporaryDirectory
			.appendingPathComponent(UUID().uuidString).appendingPathExtension(url.pathExtension)
		do {
			try FileManager.default.copyItem(at: url, to: copy)
			return try UNNotificationAttachment(identifier: id, url: copy, options: settings)
		} catch {
			try? FileManager.default.removeItem(at: copy)
			throw failed("The picture \(address) cannot be used: \(error.localizedDescription)")
		}
	}

	/// A date that has passed shows nothing, as on Android.
	static func isPast(_ options: Options) throws -> Bool {
		guard try options.string("type") == "date" else { return false }
		return try options.double("timestamp") <= Date().timeIntervalSince1970 * 1000
	}

	/// Nil shows it now.
	static func trigger(_ options: Options) throws -> UNNotificationTrigger? {
		let type = try options.string("type")
		var date = DateComponents()
		switch type {
		// Only Android has channels.
		case "channel": return nil
		case "timeInterval":
			let repeats = try options.boolOrNil("repeats") ?? false
			return try interval(options.double("seconds"), repeats)
		case "date":
			return try interval(options.double("timestamp") / 1000 - Date().timeIntervalSince1970, false)
		case "daily": break
		case "weekly": date.weekday = try options.int("weekday")
		case "monthly": date.day = try options.int("day")
		case "yearly":
			date.day = try options.int("day")
			// JavaScript counts months from 0.
			date.month = try options.int("month") + 1
		case "calendar": return try calendar(options)
		default: throw failed("Trigger of type: \(type) is not supported on iOS.")
		}
		date.hour = try options.int("hour")
		date.minute = try options.int("minute")
		return UNCalendarNotificationTrigger(dateMatching: date, repeats: true)
	}

	/// With other numbers iOS would end the app.
	private static func interval(_ seconds: Double, _ repeats: Bool) throws -> UNNotificationTrigger {
		guard !repeats || seconds >= 60 else {
			throw failed("iOS repeats a notification every 60 seconds at most")
		}
		return UNTimeIntervalNotificationTrigger(timeInterval: max(seconds, 0.001), repeats: repeats)
	}

	private static func calendar(_ options: Options) throws -> UNNotificationTrigger {
		let parts: [(String, Calendar.Component)] = [
			("year", .year), ("month", .month), ("day", .day), ("hour", .hour), ("minute", .minute), ("second", .second),
			("weekday", .weekday), ("weekOfMonth", .weekOfMonth), ("weekOfYear", .weekOfYear),
			("weekdayOrdinal", .weekdayOrdinal),
		]
		var date = DateComponents()
		date.calendar = Calendar(identifier: .iso8601)
		if let zone = try options.stringOrNil("timezone") {
			guard let timeZone = TimeZone(identifier: zone) else { throw failed("There is no time zone \(zone)") }
			date.timeZone = timeZone
		}
		for (name, part) in parts {
			if let value = try options.intOrNil(name) { date.setValue(value, for: part) }
		}
		return UNCalendarNotificationTrigger(
			dateMatching: date, repeats: try options.boolOrNil("repeats") ?? false)
	}

	static func category(_ id: String, _ actions: Args, _ options: Options) throws -> UNNotificationCategory {
		var settings: UNNotificationCategoryOptions = []
		if try options.boolOrNil("customDismissAction") == true { settings.insert(.customDismissAction) }
		if try options.boolOrNil("allowInCarPlay") == true { settings.insert(.allowInCarPlay) }
		if try options.boolOrNil("showTitle") == true { settings.insert(.hiddenPreviewsShowTitle) }
		if try options.boolOrNil("showSubtitle") == true { settings.insert(.hiddenPreviewsShowSubtitle) }
		let intents = try options.listOrNil("intentIdentifiers").map { list in
			try (0..<list.count).map { try list.string($0) }
		}
		return UNNotificationCategory(
			identifier: id,
			actions: try (0..<actions.count).map { try action(actions.options($0)) },
			intentIdentifiers: intents ?? [],
			hiddenPreviewsBodyPlaceholder: try options.stringOrNil("previewPlaceholder"),
			categorySummaryFormat: try options.stringOrNil("categorySummaryFormat"),
			options: settings)
	}

	private static func action(_ action: Options) throws -> UNNotificationAction {
		let options = try action.options("options")
		var settings: UNNotificationActionOptions = []
		if try options.boolOrNil("opensAppToForeground") ?? true { settings.insert(.foreground) }
		if try options.boolOrNil("isDestructive") == true { settings.insert(.destructive) }
		if try options.boolOrNil("isAuthenticationRequired") == true { settings.insert(.authenticationRequired) }
		let (id, title) = (try action.string("identifier"), try action.string("buttonTitle"))
		guard let text = action["textInput"] as? Options else {
			return UNNotificationAction(identifier: id, title: title, options: settings)
		}
		return UNTextInputNotificationAction(
			identifier: id, title: title, options: settings,
			textInputButtonTitle: try text.stringOrNil("submitButtonTitle") ?? "",
			textInputPlaceholder: try text.stringOrNil("placeholder") ?? "")
	}
}
