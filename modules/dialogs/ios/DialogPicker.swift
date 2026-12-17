import Sveltynx
import UIKit

struct PickerQuestion {
	let mode: UIDatePicker.Mode
	let date: Date
	let minimum: Date?
	let maximum: Date?
	let title: String?
	let is24Hour: Bool?
	let formatter: DateFormatter

	init(_ options: Options) throws {
		let formatter = DateFormatter()
		var calendar = Calendar(identifier: .gregorian)
		calendar.timeZone = .current
		formatter.calendar = calendar
		formatter.locale = Locale(identifier: "en_US_POSIX")
		formatter.timeZone = .current
		switch try options.string("mode") {
		case "date":
			mode = .date
			formatter.dateFormat = "yyyy-MM-dd"
		case "time":
			mode = .time
			formatter.dateFormat = "HH:mm"
			// Put a time and its limits on the same day, independently of the day JS will use.
			formatter.defaultDate = calendar.date(from: DateComponents(year: 2001, month: 1, day: 15))
		case "datetime":
			mode = .dateAndTime
			formatter.dateFormat = "yyyy-MM-dd'T'HH:mm"
		default:
			throw ModuleError("ERR_INVALID_ARGUMENT", "The picker mode must be date, time or datetime")
		}
		func read(_ key: String) throws -> Date? {
			guard let text = try options.stringOrNil(key) else { return nil }
			guard let date = formatter.date(from: text) else {
				throw ModuleError("ERR_INVALID_ARGUMENT", "Invalid picker \(key): \(text)")
			}
			return date
		}
		guard let date = try read("value") else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "The picker needs a value")
		}
		self.date = date
		minimum = try read("minimum")
		maximum = try read("maximum")
		title = try options.stringOrNil("title")
		is24Hour = try options.boolOrNil("is24Hour")
		self.formatter = formatter
	}
}

final class DialogPicker: UIViewController {
	private let question: PickerQuestion
	private let answer: (String?) -> Void
	private let picker = UIDatePicker()

	init(question: PickerQuestion, answer: @escaping (String?) -> Void) {
		self.question = question
		self.answer = answer
		super.init(nibName: nil, bundle: nil)
		modalPresentationStyle = .pageSheet
		sheetPresentationController?.detents = [.medium(), .large()]
		sheetPresentationController?.prefersGrabberVisible = true
	}

	required init?(coder: NSCoder) { nil }

	override func viewDidLoad() {
		super.viewDidLoad()
		view.backgroundColor = .systemBackground
		picker.datePickerMode = question.mode
		picker.preferredDatePickerStyle = question.mode == .time ? .wheels : .inline
		if question.mode != .date, let is24Hour = question.is24Hour {
			let cycle = is24Hour ? "h23" : "h12"
			let locale = Locale.current.identifier
			let separator = locale.contains("@") ? ";" : "@"
			picker.locale = Locale(identifier: "\(locale)\(separator)hours=\(cycle)")
		}
		picker.calendar = question.formatter.calendar
		picker.timeZone = question.formatter.timeZone
		picker.minimumDate = question.minimum
		picker.maximumDate = question.maximum
		picker.date = question.date

		let bar = UINavigationBar()
		let item = UINavigationItem(title: question.title ?? "")
		item.leftBarButtonItem = UIBarButtonItem(title: dialogText("Cancel"), style: .plain, target: self, action: #selector(cancel))
		item.rightBarButtonItem = UIBarButtonItem(title: dialogText("OK"), style: .done, target: self, action: #selector(accept))
		bar.items = [item]

		let scroll = UIScrollView()
		for child in [bar, scroll] {
			child.translatesAutoresizingMaskIntoConstraints = false
			view.addSubview(child)
		}
		picker.translatesAutoresizingMaskIntoConstraints = false
		scroll.addSubview(picker)
		let safe = view.safeAreaLayoutGuide
		let content = scroll.contentLayoutGuide
		let frame = scroll.frameLayoutGuide
		NSLayoutConstraint.activate([
			bar.topAnchor.constraint(equalTo: safe.topAnchor),
			bar.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
			bar.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
			scroll.topAnchor.constraint(equalTo: bar.bottomAnchor),
			scroll.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
			scroll.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
			scroll.bottomAnchor.constraint(equalTo: safe.bottomAnchor),
			content.widthAnchor.constraint(equalTo: frame.widthAnchor),
			picker.centerXAnchor.constraint(equalTo: content.centerXAnchor),
			picker.leadingAnchor.constraint(greaterThanOrEqualTo: content.leadingAnchor, constant: 8),
			picker.trailingAnchor.constraint(lessThanOrEqualTo: content.trailingAnchor, constant: -8),
			picker.topAnchor.constraint(equalTo: content.topAnchor),
			picker.bottomAnchor.constraint(equalTo: content.bottomAnchor, constant: -12),
		])
	}

	@objc private func cancel() { answer(nil) }
	@objc private func accept() { answer(question.formatter.string(from: picker.date)) }

	override func accessibilityPerformEscape() -> Bool {
		cancel()
		return true
	}
}
