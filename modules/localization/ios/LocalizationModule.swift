import Foundation
import Sveltynx

final class LocalizationModule: NativeModule {
	private var observers: [NSObjectProtocol] = []

	override func define() {
		function("locales") { _ in Locale.preferredLanguages.map(Self.describe) }
		function("calendars") { _ in [Self.calendar()] }
	}

	/// The region, the separators and the units are settings of their own on iOS, and the same for
	/// each language.
	private static func describe(_ tag: String) -> [String: Any?] {
		let phone = Locale.current
		let locale = Locale(identifier: tag)
		let region = phone.regionCode
		let isRightToLeft =
			locale.languageCode.map { NSLocale.characterDirection(forLanguage: $0) == .rightToLeft } ?? false
		return [
			"languageTag": tag,
			"languageCode": locale.languageCode,
			"languageScriptCode": locale.scriptCode ?? script(of: locale),
			"regionCode": region,
			"languageRegionCode": locale.regionCode ?? region,
			"currencyCode": phone.currencyCode,
			"currencySymbol": phone.currencySymbol,
			"languageCurrencyCode": locale.currencyCode ?? phone.currencyCode,
			"languageCurrencySymbol": locale.currencyCode == nil ? phone.currencySymbol : locale.currencySymbol,
			"decimalSeparator": phone.decimalSeparator,
			"digitGroupingSeparator": phone.groupingSeparator,
			"textDirection": isRightToLeft ? "rtl" : "ltr",
			"measurementSystem": measurementSystem(phone),
			"temperatureUnit": region == nil ? nil : temperatureUnit(phone),
		]
	}

	private static func script(of locale: Locale) -> String? {
		guard #available(iOS 16, *) else { return nil }
		return locale.language.script?.identifier
	}

	private static func measurementSystem(_ locale: Locale) -> String {
		if #available(iOS 16, *) {
			switch locale.measurementSystem {
			case .us: return "us"
			case .uk: return "uk"
			default: return "metric"
			}
		}
		if locale.regionCode == "GB" { return "uk" }
		return locale.usesMetricSystem ? "metric" : "us"
	}

	/// The formatter writes the unit that the user chose.
	private static func temperatureUnit(_ locale: Locale) -> String {
		let formatter = MeasurementFormatter()
		formatter.locale = locale
		let text = formatter.string(from: Measurement(value: 0, unit: UnitTemperature.celsius))
		return text.contains("F") ? "fahrenheit" : "celsius"
	}

	private static func calendar() -> [String: Any?] {
		let calendar = Calendar.current
		let hour = DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current) ?? "H"
		return [
			"calendar": name(of: calendar.identifier),
			// Only a clock of 12 hours has a place for AM and PM.
			"uses24hourClock": !hour.contains { "abB".contains($0) },
			"firstWeekday": calendar.firstWeekday,
			"timeZone": TimeZone.current.identifier,
		]
	}

	private static func name(of calendar: Calendar.Identifier) -> String? {
		switch calendar {
		case .buddhist: return "buddhist"
		case .chinese: return "chinese"
		case .coptic: return "coptic"
		case .ethiopicAmeteAlem: return "ethioaa"
		case .ethiopicAmeteMihret: return "ethiopic"
		case .gregorian: return "gregory"
		case .hebrew: return "hebrew"
		case .indian: return "indian"
		case .islamic: return "islamic"
		case .islamicCivil: return "islamic-civil"
		case .islamicTabular: return "islamic-tbla"
		case .islamicUmmAlQura: return "islamic-umalqura"
		case .iso8601: return "iso8601"
		case .japanese: return "japanese"
		case .persian: return "persian"
		case .republicOfChina: return "roc"
		@unknown default: return nil
		}
	}

	/// iOS starts an app again for another language. The region, the clock and the time zone change
	/// while it runs.
	override func onObserve(_ event: String, observed: Bool) {
		stop()
		guard observed else { return }
		let names: [Notification.Name] = [NSLocale.currentLocaleDidChangeNotification, .NSSystemTimeZoneDidChange]
		observers = names.map { name in
			NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
				self?.emit("change")
			}
		}
	}

	private func stop() {
		observers.forEach { NotificationCenter.default.removeObserver($0) }
		observers = []
	}

	override func onDestroy() { stop() }
}
