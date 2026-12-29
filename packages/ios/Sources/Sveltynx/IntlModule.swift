import Foundation
import JavaScriptCore

/// The other half of the `Intl` global. iOS comes with a JavaScript engine that has all of it, on
/// the same data as `NumberFormatter` and `DateFormatter`, so this asks that engine. What it gives
/// is what Safari on the same phone gives. The engine starts with the first formatter.
///
/// `intl.ts` has checked the options, and keeps the number of each formatter.
final class IntlModule: NativeModule {
	private var engine: JSContext?
	private var answers: JSValue?
	private var zone = TimeZone.current.identifier

	override func define() {
		for name in ["make", "about", "format", "parts", "range", "compare", "supported", "canonical", "values", "normalize"] {
			function(name) { [weak self] args in
				// The numbers of `make` and the texts of `format` go through as they are.
				try self?.ask(name, (0..<args.count).map { Self.plain(args[$0]) })
			}
		}
	}

	private func ask(_ name: String, _ args: [Any]) throws -> Any? {
		if answers == nil { try start() }
		let now = TimeZone.current.identifier
		if now != zone {
			zone = now
			answers?.invokeMethod("setZone", withArguments: [now])
		}
		let answer = answers?.invokeMethod(name, withArguments: args)
		if let error = engine?.exception {
			engine?.exception = nil
			let kind = error.forProperty("name")?.toString() ?? ""
			throw ModuleError(kind == "RangeError" ? kind : "ERR_INTL", error.forProperty("message")?.toString() ?? "\(error)")
		}
		guard let answer, !answer.isUndefined, !answer.isNull else { return nil }
		return Self.swift(answer.toObject())
	}

	private func start() throws {
		guard let engine = JSContext() else { throw ModuleError("ERR_INTL", "iOS gave no JavaScript engine") }
		self.engine = engine
		answers = engine.evaluateScript(Self.script)
		answers?.invokeMethod("setZone", withArguments: [zone])
	}

	private static func plain(_ value: Any?) -> Any {
		switch value {
		case let list as Args: return (0..<list.count).map { plain(list[$0]) }
		case let options as Options:
			return Dictionary(uniqueKeysWithValues: options.keys.map { ($0, plain(options[$0])) })
		default: return value ?? NSNull()
		}
	}

	/// The other way: the engine gives dictionaries of Objective-C.
	private static func swift(_ value: Any?) -> Any? {
		switch value {
		case let items as [String: Any]: return items.mapValues { swift($0) ?? NSNull() }
		case let items as [Any]: return items.map { swift($0) ?? NSNull() }
		default: return value
		}
	}

	override func onDestroy() {
		answers = nil
		engine = nil
	}

	/// `packages/core/test/intl.test.ts` runs it too.
	static let script = #"""
		(() => {
			const made = [];
			let zone;
			// JSON has no word for these.
			const read = (value) => /^(NaN|-?Infinity|-0)$/.test(value) ? Number(value) : value;
			// A browser writes a plain space before "PM". In numbers the narrow one stays.
			const plain = (kind, text) => kind === "DateTimeFormat" ? text.replace(/\u202f/g, " ") : text;
			const create = (kind, locales, options) => {
				if (kind === "Locale") return new Intl.Locale(locales[0], options);
				// An engine keeps the time zone it started with. This one goes where the phone goes.
				if (kind === "DateTimeFormat" && zone) options = { timeZone: zone, ...options };
				// "true" and "false" are words here, and the option is not.
				if (options.useGrouping === "true") options = { ...options, useGrouping: true };
				if (options.useGrouping === "false") options = { ...options, useGrouping: false };
				const known = Intl[kind].supportedLocalesOf(locales);
				return new Intl[kind](known.length ? known : locales, options);
			};
			const about = ({ kind, formatter }) => {
				if (kind !== "Locale") return { ...formatter.resolvedOptions() };
				const own = {};
				for (const name of ["baseName", "language", "script", "region", "calendar", "collation", "hourCycle", "caseFirst", "numeric", "numberingSystem"]) {
					if (formatter[name] !== undefined) own[name] = formatter[name];
				}
				const week = formatter.getWeekInfo?.() ?? formatter.weekInfo;
				const text = formatter.getTextInfo?.() ?? formatter.textInfo;
				return {
					tag: String(formatter),
					maximal: String(formatter.maximize()),
					minimal: String(formatter.minimize()),
					direction: text?.direction,
					weekInfo: week && { firstDay: week.firstDay, weekend: week.weekend },
					own,
				};
			};
			const calls = {
				NumberFormat: (formatter, value) => formatter.format(read(value)),
				DateTimeFormat: (formatter, time) => plain("DateTimeFormat", formatter.format(time)),
				PluralRules: (formatter, value) => formatter.select(Number(read(value))),
				RelativeTimeFormat: (formatter, value, unit) => formatter.format(Number(read(value)), unit),
				ListFormat: (formatter, list) => formatter.format(list),
				DisplayNames: (formatter, code) => formatter.of(code),
			};
			const refuse = (what) => {
				throw new RangeError(`${what} does not work on this version of iOS`);
			};
			return {
				setZone(name) {
					zone = name;
					for (const one of made) {
						if (one.kind === "DateTimeFormat") one.formatter = create(one.kind, one.locales, one.options);
					}
				},
				make(kind, locales, options) {
					if (!Intl[kind]) refuse(`Intl.${kind}`);
					const one = { kind, locales, options, formatter: create(kind, locales, options) };
					made.push(one);
					return { id: made.length - 1, about: about(one) };
				},
				about: (id) => about(made[id]),
				format: (id, ...values) => calls[made[id].kind](made[id].formatter, ...values),
				parts(id, value, unit) {
					const { kind, formatter } = made[id];
					return formatter.formatToParts(read(value), unit).flatMap((part) => [part.type, plain(kind, part.value)]);
				},
				range(id, from, to) {
					const { kind, formatter } = made[id];
					if (!formatter.formatRange) refuse(`The formatRange of ${kind}`);
					return plain(kind, formatter.formatRange(read(from), read(to)));
				},
				compare: (id, a, b) => made[id].formatter.compare(a, b),
				supported: (locales) => Intl.NumberFormat.supportedLocalesOf(locales),
				canonical: (locales) => Intl.getCanonicalLocales(locales),
				values: (key) => Intl.supportedValuesOf ? Intl.supportedValuesOf(key) : refuse("supportedValuesOf"),
				// For `normalize.ts`.
				normalize: (text, form) => text.normalize(form),
			};
		})()
		"""#
}
