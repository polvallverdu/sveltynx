// Shared by the app's module and the widget extension: "sveltynx ios" puts this folder into both.
import Foundation

/// A JSON value, which a Live Activity's state can hold, as ActivityKit wants it `Codable` and `Hashable`.
enum SveltynxJSON: Codable, Hashable {
	case null
	case bool(Bool)
	case number(Double)
	case string(String)
	case array([SveltynxJSON])
	case object([String: SveltynxJSON])

	init(from decoder: Decoder) throws {
		let container = try decoder.singleValueContainer()
		if container.decodeNil() { self = .null }
		else if let value = try? container.decode(Bool.self) { self = .bool(value) }
		else if let value = try? container.decode(Double.self) { self = .number(value) }
		else if let value = try? container.decode(String.self) { self = .string(value) }
		else if let value = try? container.decode([SveltynxJSON].self) { self = .array(value) }
		else { self = .object(try container.decode([String: SveltynxJSON].self)) }
	}

	func encode(to encoder: Encoder) throws {
		var container = encoder.singleValueContainer()
		switch self {
		case .null: try container.encodeNil()
		case let .bool(value): try container.encode(value)
		case let .number(value): try container.encode(value)
		case let .string(value): try container.encode(value)
		case let .array(value): try container.encode(value)
		case let .object(value): try container.encode(value)
		}
	}

	static func parse(_ text: String?) -> SveltynxJSON {
		guard let data = text?.data(using: .utf8) else { return .null }
		return (try? JSONDecoder().decode(SveltynxJSON.self, from: data)) ?? .null
	}

	var text: String {
		guard let data = try? JSONEncoder().encode(self) else { return "null" }
		return String(decoding: data, as: UTF8.self)
	}

	subscript(key: String) -> SveltynxJSON {
		if case let .object(values) = self { return values[key] ?? .null }
		return .null
	}

	var string: String? { if case let .string(value) = self { return value }; return nil }
	var number: Double? {
		switch self {
		case let .number(value): return value
		case let .string(value): return Double(value)
		default: return nil
		}
	}
	var list: [SveltynxJSON] { if case let .array(value) = self { return value }; return [] }
	var isNull: Bool { if case .null = self { return true }; return false }

	var truthy: Bool {
		switch self {
		case .null: return false
		case let .bool(value): return value
		case let .number(value): return value != 0 && !value.isNaN
		case let .string(value): return !value.isEmpty
		case let .array(value): return !value.isEmpty
		case .object: return true
		}
	}

	/// As JavaScript writes it: whole numbers without a point, others with at most two places.
	var formatted: String {
		switch self {
		case .null: return ""
		case let .bool(value): return value ? "true" : "false"
		case let .string(value): return value
		case let .number(value):
			let rounded = (value * 100).rounded() / 100
			if rounded == rounded.rounded(), abs(rounded) < 1e15 { return String(Int64(rounded)) }
			return String(rounded)
		case .array, .object: return text
		}
	}

	/// A date from milliseconds or an ISO text, such as JSON makes of a JavaScript `Date`.
	var date: Date? {
		if case let .number(value) = self { return Date(timeIntervalSince1970: value / 1000) }
		guard let text = string else { return nil }
		if let value = Double(text) { return Date(timeIntervalSince1970: value / 1000) }
		let format = ISO8601DateFormatter()
		format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
		if let date = format.date(from: text) { return date }
		format.formatOptions = [.withInternetDateTime]
		return format.date(from: text)
	}
}

/// Fills a template in with its data, as `resolve` in the package's `template.ts` does.
enum SveltynxTemplate {
	private static let open: Character = "\u{E000}"
	private static let close: Character = "\u{E001}"

	static func resolve(_ template: SveltynxJSON, _ props: SveltynxJSON, _ scope: [String: SveltynxJSON] = [:]) -> SveltynxJSON {
		switch template {
		case let .string(text):
			return text.contains(open) ? .string(fill(text, props, scope)) : template
		case let .array(items):
			return .array(items.flatMap { item -> [SveltynxJSON] in
				let done = resolve(item, props, scope)
				let kind = item["t"].string
				if (kind == "each" || kind == "when"), case let .array(list) = done { return list }
				return done.isNull ? [] : [done]
			})
		case let .object(values):
			if values.count == 1, let path = values["$"]?.string { return lookup(path, props, scope) }
			switch values["t"]?.string {
			case "when":
				let chosen = resolve(values["if"] ?? .null, props, scope).truthy ? values["yes"] : values["no"]
				return resolve(chosen ?? .null, props, scope)
			case "each":
				let name = "$\(Int(values["as"]?.number ?? 0))"
				return .array(resolve(values["of"] ?? .null, props, scope).list.map { item in
					var inner = scope
					inner[name] = item
					return resolve(values["do"] ?? .null, props, inner)
				})
			default:
				return .object(values.mapValues { resolve($0, props, scope) })
			}
		default:
			return template
		}
	}

	private static func fill(_ text: String, _ props: SveltynxJSON, _ scope: [String: SveltynxJSON]) -> String {
		var result = ""
		var path: String?
		for character in text {
			if character == open { path = "" }
			else if character == close, let found = path {
				result += lookup(found, props, scope).formatted
				path = nil
			} else if path != nil { path?.append(character) }
			else { result.append(character) }
		}
		return result
	}

	private static func lookup(_ path: String, _ props: SveltynxJSON, _ scope: [String: SveltynxJSON]) -> SveltynxJSON {
		let keys = path.split(separator: ".", omittingEmptySubsequences: false).map(String.init)
		guard let first = keys.first else { return .null }
		var value = first.hasPrefix("$") ? scope[first] ?? .null : props[first]
		for key in keys.dropFirst() {
			switch value {
			case let .object(values): value = values[key] ?? .null
			case let .array(items):
				if key == "length" { value = .number(Double(items.count)) }
				else if let index = Int(key), items.indices.contains(index) { value = items[index] }
				else { value = .null }
			default: return .null
			}
		}
		return value
	}
}

/// What the app and its widgets share: the App Group's settings, and a folder for pictures.
enum SveltynxWidgetStore {
	static var group: String? {
		Bundle.main.object(forInfoDictionaryKey: "SveltynxWidgetsAppGroup") as? String
	}

	static var defaults: UserDefaults? { group.flatMap { UserDefaults(suiteName: $0) } }

	static var directory: URL? {
		guard let group, let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) else { return nil }
		let folder = container.appendingPathComponent("sveltynx-widgets", isDirectory: true)
		try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		return folder
	}

	struct Entry {
		let date: Date
		let props: String
	}

	static func template(_ widget: String) -> SveltynxJSON { .parse(defaults?.string(forKey: "widget.\(widget).template")) }

	static func timeline(_ widget: String) -> [Entry] {
		SveltynxJSON.parse(defaults?.string(forKey: "widget.\(widget).timeline")).list.compactMap { entry in
			guard let date = entry["date"].number, let props = entry["props"].string else { return nil }
			return Entry(date: Date(timeIntervalSince1970: date / 1000), props: props)
		}
	}

	static func save(_ widget: String, template: String?, timeline: [Entry]?) {
		if let template { defaults?.set(template, forKey: "widget.\(widget).template") }
		if let timeline {
			let list = SveltynxJSON.array(timeline.map {
				.object(["date": .number($0.date.timeIntervalSince1970 * 1000), "props": .string($0.props)])
			})
			defaults?.set(list.text, forKey: "widget.\(widget).timeline")
		}
	}

	static func activityTemplate(_ name: String) -> SveltynxJSON { .parse(defaults?.string(forKey: "activity.template.\(name)")) }

	static func saveActivityTemplate(_ name: String, _ template: String) {
		defaults?.set(template, forKey: "activity.template.\(name)")
	}
}
