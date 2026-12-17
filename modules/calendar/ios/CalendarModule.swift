import CoreLocation
import EventKit
import EventKitUI
import Sveltynx
import UIKit

final class CalendarModule: NativeModule, EKEventEditViewDelegate, EKEventViewDelegate, UIAdaptivePresentationControllerDelegate {
	private let store = EKEventStore()
	private var dialog: UIViewController?
	private var answer: CheckedContinuation<[String: Any?], Error>?

	override func define() {
		for (name, type) in [("Calendar", EKEntityType.event), ("Reminders", .reminder)] {
			asyncFunction("get\(name)PermissionsAsync") { _ in Self.permissionResponse(Self.status(type)) }
			asyncFunction("request\(name)PermissionsAsync") { [weak self] _ in
				try await self?.request(type)
				return Self.permissionResponse(Self.status(type))
			}
		}
		asyncFunction("getCalendarsAsync", on: { _ in .main }) { [unowned self] args in
			let types: [EKEntityType] = try args.stringOrNil(0).map { [Self.entity($0)] } ?? [.event, .reminder]
			return try types.flatMap { type in
				try Self.require(type)
				return store.calendars(for: type).map(serializeCalendar(calendar:))
			}
		}
		asyncFunction("getDefaultCalendarAsync", on: { _ in .main }) { [unowned self] _ in
			try Self.require(.event)
			guard let calendar = store.defaultCalendarForNewEvents else {
				throw ModuleError("ERR_CALENDAR_NOT_FOUND", "No default event calendar exists")
			}
			return serializeCalendar(calendar: calendar)
		}
		asyncFunction("saveCalendarAsync", on: { _ in .main }) { [unowned self] args in try saveCalendar(args.options(0)) }
		asyncFunction("deleteCalendarAsync", on: { _ in .main }) { [unowned self] args in
			let calendar = try findCalendar(args.string(0))
			try Self.require(calendar.allowedEntityTypes.contains(.event) ? .event : .reminder)
			try store.removeCalendar(calendar, commit: true)
			return nil
		}
		asyncFunction("getSourcesAsync", on: { _ in .main }) { [unowned self] _ in store.sources.map(serialize(ekSource:)) }
		asyncFunction("getSourceByIdAsync", on: { _ in .main }) { [unowned self] args in
			guard let source = store.source(withIdentifier: try args.string(0)) else {
				throw ModuleError("ERR_SOURCE_NOT_FOUND", "The calendar source does not exist")
			}
			return serialize(ekSource: source)
		}
		asyncFunction("getEventsAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.event)
			let start = try Self.requiredDate(args[0], "startDate")
			let end = try Self.requiredDate(args[1], "endDate")
			let ids = try args.list(2)
			let calendars = try (0..<ids.count).map { try findCalendar(ids.string($0)) }
			let predicate = store.predicateForEvents(withStart: start, end: end, calendars: calendars)
			return store.events(matching: predicate).map(serializeCalendar(event:))
		}
		asyncFunction("getEventByIdAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.event)
			return serializeCalendar(event: try findEvent(args.string(0), at: Self.date(args[1])))
		}
		asyncFunction("saveEventAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.event)
			let details = try args.options(0)
			let event = try makeEvent(details)
			guard event.startDate != nil, event.endDate != nil else {
				throw ModuleError("ERR_INVALID_ARGUMENT", "An event needs a startDate and endDate")
			}
			try store.save(event, span: Self.span(args.options(1)), commit: true)
			return event.calendarItemIdentifier
		}
		asyncFunction("deleteEventAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.event)
			let details = try args.options(0)
			let event = try findEvent(details.string("id"), at: Self.date(details["instanceStartDate"]))
			try store.remove(event, span: Self.span(args.options(1)), commit: true)
			return nil
		}
		asyncFunction("getAttendeesForEventAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.event)
			let details = try args.options(0)
			return try findEvent(details.string("id"), at: Self.date(details["instanceStartDate"]))
				.attendees?.map(serialize(attendee:)) ?? []
		}
		asyncFunction("getRemindersAsync") { [unowned self] args in try await reminders(args) }
		asyncFunction("getReminderByIdAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.reminder)
			return serialize(try findReminder(args.string(0)))
		}
		asyncFunction("saveReminderAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.reminder)
			return try saveReminder(args.options(0))
		}
		asyncFunction("deleteReminderAsync", on: { _ in .main }) { [unowned self] args in
			try Self.require(.reminder)
			try store.remove(findReminder(args.string(0)), commit: true)
			return nil
		}
		for name in ["createEventInCalendarAsync", "openEventInCalendarAsync", "editEventInCalendarAsync"] {
			asyncFunction(name) { [unowned self] args in try await show(name, args.options(0)) }
		}
		function("openEventInCalendar") { [weak self] args in
			let options = try args.options(0)
			Task { @MainActor [weak self] in _ = try? await self?.show("openEventInCalendarAsync", options) }
			return nil
		}
	}

	private static func entity(_ value: String) -> EKEntityType { value == "reminder" ? .reminder : .event }

	private static func status(_ type: EKEntityType) -> String {
		switch EKEventStore.authorizationStatus(for: type) {
		case .authorized: return "granted"
		case .notDetermined: return "undetermined"
		default: return "denied"
		}
	}

	private static func require(_ type: EKEntityType) throws {
		guard status(type) == "granted" else {
			throw ModuleError("ERR_CALENDAR_PERMISSION", "\(type == .event ? "CALENDAR" : "REMINDERS") permission is required")
		}
	}

	@MainActor private func request(_ type: EKEntityType) async throws {
		if #available(iOS 17.0, *) {
			if type == .event { _ = try await store.requestFullAccessToEvents() }
			else { _ = try await store.requestFullAccessToReminders() }
		} else {
			_ = try await store.requestAccess(to: type)
		}
	}

	private func findCalendar(_ id: String) throws -> EKCalendar {
		guard let calendar = store.calendar(withIdentifier: id) else {
			throw ModuleError("ERR_CALENDAR_NOT_FOUND", "No calendar has id \(id)")
		}
		return calendar
	}

	private func saveCalendar(_ details: Options) throws -> String {
		let calendar: EKCalendar
		if let id = try details.stringOrNil("id") {
			calendar = try findCalendar(id)
			try Self.require(calendar.allowedEntityTypes.contains(.event) ? .event : .reminder)
		} else {
			let type = Self.entity(try details.stringOrNil("entityType") ?? "event")
			try Self.require(type)
			calendar = EKCalendar(for: type, eventStore: store)
		}
		if let title = try details.stringOrNil("title") { calendar.title = title }
		let sourceID = try details.stringOrNil("sourceId") ?? details.options("source").stringOrNil("id")
		if let sourceID {
			guard let source = store.source(withIdentifier: sourceID) else {
				throw ModuleError("ERR_SOURCE_NOT_FOUND", "No calendar source has id \(sourceID)")
			}
			calendar.source = source
		} else if calendar.source == nil {
			calendar.source = store.sources.first { $0.sourceType == .local }
		}
		if let color = try details.stringOrNil("color") {
			let hex = color.hasPrefix("#") ? String(color.dropFirst()) : color
			guard hex.count == 6, let rgb = UInt32(hex, radix: 16) else {
				throw ModuleError("ERR_INVALID_ARGUMENT", "Invalid calendar color")
			}
			calendar.cgColor = UIColor(
				red: CGFloat(rgb >> 16) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
				blue: CGFloat(rgb & 255) / 255, alpha: 1
			).cgColor
		}
		try store.saveCalendar(calendar, commit: true)
		return calendar.calendarIdentifier
	}

	private static func date(_ value: Any?) -> Date? {
		if let number = value as? NSNumber { return Date(timeIntervalSince1970: number.doubleValue / 1000) }
		guard let text = value as? String else { return nil }
		return dateFormatter.date(from: text) ?? ISO8601DateFormatter().date(from: text)
	}

	private static func requiredDate(_ value: Any?, _ name: String) throws -> Date {
		guard let date = date(value) else { throw ModuleError("ERR_INVALID_ARGUMENT", "Invalid \(name)") }
		return date
	}

	private static func span(_ options: Options) throws -> EKSpan {
		try options.boolOrNil("futureEvents") == true ? .futureEvents : .thisEvent
	}

	private func findEvent(_ id: String, at occurrence: Date?) throws -> EKEvent {
		guard let event = store.calendarItem(withIdentifier: id) as? EKEvent ?? store.event(withIdentifier: id) else {
			throw ModuleError("ERR_EVENT_NOT_FOUND", "No event has id \(id)")
		}
		guard let occurrence else { return event }
		let predicate = store.predicateForEvents(
			withStart: occurrence.addingTimeInterval(-1), end: occurrence.addingTimeInterval(1),
			calendars: [event.calendar]
		)
		guard let match = store.events(matching: predicate).first(where: {
			$0.calendarItemIdentifier == id || $0.eventIdentifier == event.eventIdentifier
		}) else { throw ModuleError("ERR_EVENT_NOT_FOUND", "No recurring event occurs at the requested time") }
		return match
	}

	private func makeEvent(_ details: Options) throws -> EKEvent {
		let event: EKEvent
		if let id = try details.stringOrNil("id") {
			event = try findEvent(id, at: Self.date(details["instanceStartDate"]))
		} else {
			event = EKEvent(eventStore: store)
			event.calendar = store.defaultCalendarForNewEvents
		}
		try apply(details, to: event)
		if let start = details["startDate"] { event.startDate = try Self.requiredDate(start, "startDate") }
		if let end = details["endDate"] { event.endDate = try Self.requiredDate(end, "endDate") }
		if let allDay = try details.boolOrNil("allDay") { event.isAllDay = allDay }
		if let value = try details.stringOrNil("availability") {
			event.availability = ["busy": .busy, "free": .free, "tentative": .tentative, "unavailable": .unavailable][value] ?? .notSupported
		}
		return event
	}

	private func findReminder(_ id: String) throws -> EKReminder {
		guard let reminder = store.calendarItem(withIdentifier: id) as? EKReminder else {
			throw ModuleError("ERR_REMINDER_NOT_FOUND", "No reminder has id \(id)")
		}
		return reminder
	}

	private func saveReminder(_ details: Options) throws -> String {
		let reminder: EKReminder
		if let id = try details.stringOrNil("id") { reminder = try findReminder(id) }
		else {
			reminder = EKReminder(eventStore: store)
			reminder.calendar = store.defaultCalendarForNewReminders()
		}
		try apply(details, to: reminder)
		let allDay = try details.boolOrNil("allDay") ?? false
		let components: Set<Calendar.Component> = allDay ? [.year, .month, .day] : [.year, .month, .day, .hour, .minute, .second]
		if let start = Self.date(details["startDate"]) { reminder.startDateComponents = Calendar.current.dateComponents(components, from: start) }
		if let due = Self.date(details["dueDate"]) { reminder.dueDateComponents = Calendar.current.dateComponents(components, from: due) }
		if let completed = try details.boolOrNil("completed") { reminder.isCompleted = completed }
		if let date = Self.date(details["completionDate"]) { reminder.completionDate = date }
		try store.save(reminder, commit: true)
		return reminder.calendarItemIdentifier
	}

	@MainActor private func reminders(_ args: Args) async throws -> [[String: Any?]] {
		try Self.require(.reminder)
		let values = try args.list(2)
		let ids = try (0..<values.count).compactMap { try values.stringOrNil($0) }
		let calendars = ids.isEmpty ? store.calendars(for: .reminder) : try ids.map(findCalendar)
		let start = Self.date(args[0])
		let end = Self.date(args[1])
		let predicate: NSPredicate
		switch try args.stringOrNil(3) {
		case "completed": predicate = store.predicateForCompletedReminders(withCompletionDateStarting: start, ending: end, calendars: calendars)
		case "incomplete": predicate = store.predicateForIncompleteReminders(withDueDateStarting: start, ending: end, calendars: calendars)
		default: predicate = store.predicateForReminders(in: calendars)
		}
		return await withCheckedContinuation { continuation in
			_ = store.fetchReminders(matching: predicate) { reminders in
				continuation.resume(returning: (reminders ?? []).map(serialize(_:)))
			}
		}
	}

	private func apply(_ details: Options, to item: EKCalendarItem) throws {
		if let id = try details.stringOrNil("calendarId") { item.calendar = try findCalendar(id) }
		if let title = try details.stringOrNil("title") { item.title = title }
		if let location = try details.stringOrNil("location") { item.location = location }
		if let notes = try details.stringOrNil("notes") { item.notes = notes }
		if let url = try details.stringOrNil("url") { item.url = URL(string: url) }
		if let zone = try details.stringOrNil("timeZone") {
			guard let timeZone = TimeZone(identifier: zone) else { throw ModuleError("ERR_INVALID_ARGUMENT", "Invalid time zone \(zone)") }
			item.timeZone = timeZone
		}
		if let alarms = try details.listOrNil("alarms") {
			item.alarms = try (0..<alarms.count).compactMap { try Self.alarm(alarms.options($0)) }
		}
		if details.keys.contains("recurrenceRule") {
			item.recurrenceRules = try Self.recurrence(details.options("recurrenceRule")).map { [$0] }
		}
	}

	private static func alarm(_ options: Options) throws -> EKAlarm? {
		let alarm: EKAlarm
		if let date = date(options["absoluteDate"]) { alarm = EKAlarm(absoluteDate: date) }
		else if let minutes = try options.doubleOrNil("relativeOffset") { alarm = EKAlarm(relativeOffset: 60 * minutes) }
		else if options["structuredLocation"] != nil { alarm = EKAlarm() }
		else { return nil }
		if options["structuredLocation"] != nil {
			let location = try options.options("structuredLocation")
			let coords = try location.options("coords")
			if let latitude = try coords.doubleOrNil("latitude"), let longitude = try coords.doubleOrNil("longitude") {
				let structure = EKStructuredLocation(title: try location.stringOrNil("title") ?? "")
				structure.geoLocation = CLLocation(latitude: latitude, longitude: longitude)
				structure.radius = try location.doubleOrNil("radius") ?? 0
				alarm.structuredLocation = structure
				switch try location.stringOrNil("proximity") {
				case "enter": alarm.proximity = .enter
				case "leave": alarm.proximity = .leave
				default: break
				}
			}
		}
		return alarm
	}

	private static func recurrence(_ options: Options) throws -> EKRecurrenceRule? {
		let frequencies: [String: EKRecurrenceFrequency] = ["daily": .daily, "weekly": .weekly, "monthly": .monthly, "yearly": .yearly]
		guard let name = try options.stringOrNil("frequency"), let frequency = frequencies[name] else { return nil }
		let end: EKRecurrenceEnd?
		if let date = date(options["endDate"]) { end = EKRecurrenceEnd(end: date) }
		else if let count = try options.intOrNil("occurrence"), count > 0 { end = EKRecurrenceEnd(occurrenceCount: count) }
		else { end = nil }
		func numbers(_ name: String) throws -> [NSNumber]? {
			guard let values = try options.listOrNil(name) else { return nil }
			return try (0..<values.count).map { NSNumber(value: try values.int($0)) }
		}
		let values = try options.listOrNil("daysOfTheWeek")
		let days = try values.map { values in
			try (0..<values.count).compactMap { index -> EKRecurrenceDayOfWeek? in
				let day = try values.options(index)
				guard let weekDay = EKWeekday(rawValue: try day.int("dayOfTheWeek")) else { return nil }
				return EKRecurrenceDayOfWeek(weekDay, weekNumber: try day.intOrNil("weekNumber") ?? 0)
			}
		}
		return EKRecurrenceRule(
			recurrenceWith: frequency, interval: max(1, try options.intOrNil("interval") ?? 1),
			daysOfTheWeek: days, daysOfTheMonth: try numbers("daysOfTheMonth"), monthsOfTheYear: try numbers("monthsOfTheYear"),
			weeksOfTheYear: try numbers("weeksOfTheYear"), daysOfTheYear: try numbers("daysOfTheYear"),
			setPositions: try numbers("setPositions"), end: end
		)
	}

	@MainActor private func show(_ name: String, _ options: Options) async throws -> [String: Any?] {
		guard let controller, dialog == nil else {
			throw ModuleError("ERR_CALENDAR_DIALOG", "A calendar dialog cannot be presented")
		}
		let event: EKEvent
		if name == "createEventInCalendarAsync" { event = try makeEvent(options) }
		else {
			try Self.require(.event)
			event = try findEvent(options.string("id"), at: Self.date(options["instanceStartDate"]))
		}
		let presented: UIViewController
		if name == "openEventInCalendarAsync" {
			let view = EKEventViewController()
			view.event = event
			view.allowsEditing = try options.boolOrNil("allowsEditing") ?? false
			view.allowsCalendarPreview = try options.boolOrNil("allowsCalendarPreview") ?? false
			view.delegate = self
			view.navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(closeView))
			presented = UINavigationController(rootViewController: view)
		} else {
			let editor = EKEventEditViewController()
			editor.eventStore = store
			editor.event = event
			editor.editViewDelegate = self
			presented = editor
		}
		dialog = presented
		presented.presentationController?.delegate = self
		return try await withCheckedThrowingContinuation { continuation in
			answer = continuation
			controller.present(presented, animated: true)
		}
	}

	func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
		switch action {
		case .saved: finish("saved", id: controller.event?.calendarItemIdentifier)
		case .deleted: finish("deleted", id: controller.event?.calendarItemIdentifier)
		default: finish("canceled")
		}
	}

	func eventViewController(_ controller: EKEventViewController, didCompleteWith action: EKEventViewAction) {
		switch action {
		case .deleted: finish("deleted")
		case .responded: finish("responded")
		default: finish("done")
		}
	}

	@objc private func closeView() { finish("done") }
	func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { finish("canceled") }

	private func finish(_ action: String, id: String? = nil) {
		let controller = dialog
		dialog = nil
		let continuation = answer
		answer = nil
		let result: [String: Any?] = ["action": action, "id": id]
		if controller?.presentingViewController != nil {
			controller?.dismiss(animated: true) { continuation?.resume(returning: result) }
		} else {
			continuation?.resume(returning: result)
		}
	}

	override func onDestroy() { finish("canceled") }
}
