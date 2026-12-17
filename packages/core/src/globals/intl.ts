/**
 * `Intl`, with the phone's own formatters. `IntlModule.kt` and `IntlModule.swift` are the other
 * side. Here is what both share: what the standard allows, and one native formatter for all objects
 * that were made with the same options.
 */
import { NativeError, type NativeValue, nativeModule } from "../module.js";
import { onShellProps, startProps } from "../shell.js";

const native = nativeModule("Intl");

/** The values an option can have, in words, as the least and the most, or as a pattern. */
type Allowed = string | [least: number, most: number] | RegExp | typeof Boolean;
type Values = Record<string, NativeValue>;

const WIDTHS = "narrow short long";
const DIGITS = "2-digit numeric";
const NAME = /^[\da-z]{3,8}(-[\da-z]{3,8})*$/i;
const ANY = /^/;
/** What the standard allows, also as one of them per another, as in `kilometer-per-hour`. */
const UNITS =
	"acre bit byte celsius centimeter day degree fahrenheit fluid-ounce foot gallon gigabit gigabyte gram hectare hour inch kilobit kilobyte kilogram kilometer liter megabit megabyte meter microsecond mile mile-scandinavian milliliter millimeter millisecond minute month nanosecond ounce percent petabyte pound second stone terabit terabyte week yard year".split(
		" ",
	);
const ROUNDING: Record<string, Allowed> = {
	minimumIntegerDigits: [1, 21],
	minimumFractionDigits: [0, 100],
	maximumFractionDigits: [0, 100],
	minimumSignificantDigits: [1, 21],
	maximumSignificantDigits: [1, 21],
	roundingIncrement: [1, 5000],
	roundingMode: "ceil floor expand trunc halfCeil halfFloor halfExpand halfTrunc halfEven",
	roundingPriority: "auto morePrecision lessPrecision",
	trailingZeroDisplay: "auto stripIfInteger",
};
const OPTIONS: Record<string, Record<string, Allowed>> = {
	NumberFormat: {
		style: "decimal percent currency unit",
		currency: /^[a-z]{3}$/i,
		currencyDisplay: "code symbol narrowSymbol name",
		currencySign: "standard accounting",
		unit: new RegExp(`^(${UNITS.join("|")})(-per-(${UNITS.join("|")}))?$`),
		unitDisplay: WIDTHS,
		notation: "standard scientific engineering compact",
		compactDisplay: "short long",
		useGrouping: "min2 auto always true false",
		signDisplay: "auto never always exceptZero negative",
		numberingSystem: NAME,
		...ROUNDING,
	},
	DateTimeFormat: {
		calendar: NAME,
		numberingSystem: NAME,
		hour12: Boolean,
		hourCycle: "h11 h12 h23 h24",
		timeZone: ANY,
		weekday: WIDTHS,
		era: WIDTHS,
		year: DIGITS,
		month: `${DIGITS} ${WIDTHS}`,
		day: DIGITS,
		dayPeriod: WIDTHS,
		hour: DIGITS,
		minute: DIGITS,
		second: DIGITS,
		fractionalSecondDigits: [1, 3],
		timeZoneName: "short long shortOffset longOffset shortGeneric longGeneric",
		dateStyle: "full long medium short",
		timeStyle: "full long medium short",
	},
	PluralRules: { type: "cardinal ordinal", ...ROUNDING },
	RelativeTimeFormat: { style: WIDTHS, numeric: "always auto", numberingSystem: NAME },
	ListFormat: { type: "conjunction disjunction unit", style: WIDTHS },
	Collator: {
		usage: "sort search",
		sensitivity: "base accent case variant",
		ignorePunctuation: Boolean,
		numeric: Boolean,
		caseFirst: "upper lower false",
		collation: NAME,
	},
	DisplayNames: {
		type: "language region script currency calendar dateTimeField",
		style: WIDTHS,
		fallback: "code none",
		languageDisplay: "dialect standard",
	},
	Locale: {
		language: /^([a-z]{2,3}|[a-z]{5,8})$/i,
		script: /^[a-z]{4}$/i,
		region: /^([a-z]{2}|\d{3})$/i,
		calendar: NAME,
		collation: NAME,
		hourCycle: "h11 h12 h23 h24",
		caseFirst: "upper lower false",
		numeric: Boolean,
		numberingSystem: NAME,
	},
};
const COMPONENTS =
	"weekday year month day dayPeriod hour minute second fractionalSecondDigits".split(" ");

function check(name: string, value: unknown, allowed: Allowed): NativeValue {
	if (allowed === Boolean) return Boolean(value);
	if (Array.isArray(allowed)) {
		const number = Number(value);
		if (number >= allowed[0] && number <= allowed[1]) return Math.floor(number);
	} else {
		const text = String(value);
		const isAllowed =
			typeof allowed === "string"
				? ` ${allowed} `.includes(` ${text} `)
				: (allowed as RegExp).test(text);
		if (isAllowed) return text;
	}
	throw new RangeError(`${String(value)} is not a value of ${name}`);
}

/** Reads only what the standard knows, and throws for a value it does not allow. */
function read(kind: string, options: unknown): Values {
	if (options === null) throw new TypeError("The options are null");
	const values: Values = {};
	if (options === undefined) return values;
	const known = OPTIONS[kind] ?? {};
	for (const name in known) {
		const value = (options as Values)[name];
		if (value !== undefined) values[name] = check(name, value, known[name] as Allowed);
	}
	// What they choose is how to search, and there is one way here.
	for (const name of ["localeMatcher", "formatMatcher"]) {
		const value = (options as Values)[name];
		if (value !== undefined) check(name, value, /^(lookup|basic|best fit)$/);
	}
	return values;
}

function needs(values: Values, name: string, kind: string): void {
	if (values[name] === undefined) throw new TypeError(`${kind} needs the option ${name}`);
}

/** What the standard says about options that go together, or do not. */
const RULES: Record<string, (values: Values) => void> = {
	NumberFormat(values) {
		if (values.style === "currency") needs(values, "currency", "A currency");
		if (values.style === "unit") needs(values, "unit", "A unit");
		if (values.currency) values.currency = String(values.currency).toUpperCase();
		RULES.PluralRules?.(values);
	},
	PluralRules(values) {
		for (const kind of ["FractionDigits", "SignificantDigits"]) {
			const least = values[`minimum${kind}`];
			const most = values[`maximum${kind}`];
			if (least !== undefined && most !== undefined && Number(least) > Number(most)) {
				throw new RangeError(`minimum${kind} is ${least}, over the maximum of ${most}`);
			}
		}
	},
	DateTimeFormat(values) {
		const has = (name: string) => values[name] !== undefined;
		if (has("dateStyle") || has("timeStyle")) {
			const other = [...COMPONENTS, "era", "timeZoneName"].find(has);
			if (other) throw new TypeError(`${other} does not go with dateStyle and timeStyle`);
		} else if (!COMPONENTS.some(has)) {
			values.year = values.month = values.day = "numeric";
		}
		// The shorter way to say it wins, as in the standard.
		if (has("hour12")) delete values.hourCycle;
	},
	DisplayNames: (values) => needs(values, "type", "DisplayNames"),
};

/** An error of the standard has its class, so that `catch` finds what it finds in a browser. */
function call<Value>(method: string, ...args: NativeValue[]): Value {
	try {
		return native.call<Value>(method, ...args);
	} catch (error) {
		if (error instanceof NativeError && error.code === "RangeError") {
			throw new RangeError(error.message);
		}
		throw error;
	}
}

type Locales = string | { toString(): string } | readonly (string | object)[] | undefined;

let phoneLocale = startProps().locale ?? "en-US";
onShellProps((fresh) => {
	phoneLocale = fresh.locale ?? phoneLocale;
});

function tags(locales: Locales): string[] {
	if (locales === undefined) return [];
	if (locales === null) throw new TypeError("The locale is null");
	const list = typeof locales === "string" || !Array.isArray(locales) ? [locales] : locales;
	return list.map((locale) => {
		if (typeof locale !== "string" && (typeof locale !== "object" || !locale)) {
			throw new TypeError(`${String(locale)} is not a locale`);
		}
		const tag = String(locale);
		if (!/^[a-z]{2,8}(-[\da-z]{1,8})*$/i.test(tag)) {
			throw new RangeError(`"${tag}" is not a language tag`);
		}
		return tag;
	});
}

/** A native formatter. `about` is what it says of itself, as in `resolvedOptions()`. */
interface Made {
	id: number;
	about: Values;
	/** The sort key of each text, if the phone gives such keys. */
	keys?: Map<string, string>;
}
const made = new Map<string, Made>();

function make(kind: string, locales: Locales, options: unknown): Made {
	const list = tags(locales);
	const values = read(kind, options);
	const key = `${kind} ${list.length ? list : phoneLocale} ${JSON.stringify(values)}`;
	let found = made.get(key);
	if (!found) {
		RULES[kind]?.(values);
		// The last one is there if the phone knows none of them.
		found = call<Made>("make", kind, [...list, phoneLocale], values);
		if (found.about.sortKeys) found.keys = new Map();
		made.set(key, found);
	}
	return found;
}

const MADE = Symbol("Intl");
type Own = { [MADE]: Made };
type Method = (made: Made, ...args: never[]) => unknown;

/**
 * A class of `Intl`. Those in `bound` are functions that can be handed on without their object, as
 * in `list.map(format.format)`.
 */
function define(
	kind: string,
	methods: Record<string, Method>,
	bound: Record<string, Method> = {},
	needsNew = false,
): unknown {
	function Class(this: Own, locales: Locales, options: unknown): unknown {
		if (!(this instanceof Class)) {
			if (needsNew) throw new TypeError(`Intl.${kind} needs new`);
			return new (Class as unknown as new (...args: unknown[]) => unknown)(locales, options);
		}
		Object.defineProperty(this, MADE, { value: make(kind, locales, options) });
		return undefined;
	}
	const prototype: PropertyDescriptorMap = {
		[Symbol.toStringTag]: { value: `Intl.${kind}`, configurable: true },
	};
	const add = (name: string, method: Method) => {
		prototype[name] = {
			value(this: Own, ...args: never[]) {
				return method(this[MADE], ...args);
			},
			configurable: true,
			writable: true,
		};
	};
	add("resolvedOptions", ({ id }) => {
		const { sortKeys, ...about } = call<Values>("about", id);
		return about;
	});
	for (const [name, method] of Object.entries(methods)) add(name, method);
	for (const [name, method] of Object.entries(bound)) {
		prototype[name] = {
			get(this: Own) {
				const own = this[MADE];
				const value = (...args: never[]) => method(own, ...args);
				Object.defineProperty(this, name, { value, configurable: true });
				return value;
			},
			configurable: true,
		};
	}
	Object.defineProperties(Class.prototype, prototype);
	Object.defineProperty(Class, "name", { value: kind });
	return Object.assign(Class, {
		supportedLocalesOf: (locales: Locales): string[] => call("supported", tags(locales)),
	});
}

/** A number as the bridge carries it. JSON has no word for some, and a BigInt is none. */
function number(value: unknown): number | string {
	if (typeof value === "bigint") return value.toString();
	// More digits than a number holds stay as they are.
	if (typeof value === "string" && /^\s*[+-]?\d+(\.\d+)?\s*$/.test(value)) return value.trim();
	const number = Number(value);
	if (Object.is(number, -0)) return "-0";
	return Number.isFinite(number) ? number : String(number);
}

function time(value: unknown): number {
	const time = value === undefined ? Date.now() : Number(value);
	// The furthest that a Date can be.
	if (!(Math.abs(time) <= 8.64e15)) throw new RangeError("Invalid time value");
	return Math.trunc(time);
}

/** Parts come as one list: type, value, type, value. */
function parts(list: string[], more?: object): { type: string; value: string }[] {
	const found = [];
	for (let at = 0; at < list.length; at += 2) {
		const [type, value] = [list[at] as string, list[at + 1] as string];
		found.push({ type, value, ...(type !== "literal" && more) });
	}
	return found;
}

const unit = (value: unknown): string => {
	const unit = String(value).replace(/s$/, "");
	if (!/^(second|minute|hour|day|week|month|quarter|year)$/.test(unit)) {
		throw new RangeError(`${String(value)} is not a unit of time`);
	}
	return unit;
};
function finite(value: unknown): number | string {
	if (!Number.isFinite(Number(value))) throw new RangeError("The value is not a finite number");
	return number(value);
}
const texts = (list: Iterable<unknown>): string[] =>
	[...list].map((item) => {
		if (typeof item !== "string") throw new TypeError(`${String(item)} in the list is no text`);
		return item;
	});

/** The items of a list, and what is between them. */
function around(whole: string, items: string[]): string[] {
	const found: string[] = [];
	let end = 0;
	for (const item of items) {
		const start = whole.indexOf(item, end);
		if (start > end) found.push("literal", whole.slice(end, start));
		found.push("element", item);
		end = start + item.length;
	}
	if (end < whole.length) found.push("literal", whole.slice(end));
	return found;
}

/** Sorting asks for the same few texts again and again, and the keys of these are kept. */
const MOST_KEYS = 10_000;
function keyOf({ id, keys }: Made & { keys: Map<string, string> }, text: string): string {
	let key = keys.get(text);
	if (key === undefined) {
		if (keys.size >= MOST_KEYS) keys.clear();
		key = call<string>("sortKey", id, text);
		keys.set(text, key);
	}
	return key;
}
function compare(made: Made, first: unknown, second: unknown): number {
	const [a, b] = [String(first), String(second)];
	if (a === b) return 0;
	if (!made.keys) return call("compare", made.id, a, b);
	const [x, y] = [keyOf(made as never, a), keyOf(made as never, b)];
	return x < y ? -1 : x > y ? 1 : 0;
}

class Locale {
	declare readonly baseName: string;
	readonly #about: Values & { tag: string; more: Values };

	constructor(tag: string | Locale, options?: object) {
		if (typeof tag !== "string" && (typeof tag !== "object" || !tag)) {
			throw new TypeError("A locale needs a language tag");
		}
		const { about } = make("Locale", String(tag), options);
		this.#about = about as never;
		// baseName, language, script, region, calendar and so on. Those it does not say are undefined.
		Object.assign(this, about.own);
	}
	maximize(): Locale {
		return new Locale(this.#about.maximal as string);
	}
	minimize(): Locale {
		return new Locale(this.#about.minimal as string);
	}
	getTextInfo(): object {
		return { direction: this.#about.direction };
	}
	getWeekInfo(): object {
		return { ...(this.#about.weekInfo as object) };
	}
	toString(): string {
		return this.#about.tag;
	}
	get [Symbol.toStringTag](): string {
		return "Intl.Locale";
	}
}

const NEEDS_NEW = [{}, true] as const;
const intl = {
	NumberFormat: define(
		"NumberFormat",
		{
			formatToParts: ({ id }, value: unknown) => parts(call("parts", id, number(value))),
			formatRange: ({ id }, from: unknown, to: unknown) =>
				call("range", id, number(from), number(to)),
		},
		{ format: ({ id }, value: unknown) => call("format", id, number(value)) },
	),
	DateTimeFormat: define(
		"DateTimeFormat",
		{
			formatToParts: ({ id }, date: unknown) => parts(call("parts", id, time(date))),
			formatRange({ id }, from: unknown, to: unknown) {
				if (from === undefined || to === undefined) throw new TypeError("A range has two dates");
				return call("range", id, time(from), time(to));
			},
		},
		{ format: ({ id }, date: unknown) => call("format", id, time(date)) },
	),
	Collator: define("Collator", {}, { compare }),
	PluralRules: define(
		"PluralRules",
		{ select: ({ id }, value: unknown) => call("format", id, number(value)) },
		...NEEDS_NEW,
	),
	RelativeTimeFormat: define(
		"RelativeTimeFormat",
		{
			format: ({ id }, value: unknown, of: unknown) => call("format", id, finite(value), unit(of)),
			formatToParts: ({ id }, value: unknown, of: unknown) =>
				parts(call("parts", id, finite(value), unit(of)), { unit: unit(of) }),
		},
		...NEEDS_NEW,
	),
	ListFormat: define(
		"ListFormat",
		{
			format: ({ id }, list: Iterable<unknown>) => call("format", id, texts(list)),
			formatToParts: ({ id }, list: Iterable<unknown>) => {
				const items = texts(list);
				return parts(around(call("format", id, items), items));
			},
		},
		...NEEDS_NEW,
	),
	DisplayNames: define(
		"DisplayNames",
		{
			of: ({ id }, code: unknown) => call<string | null>("format", id, String(code)) ?? undefined,
		},
		...NEEDS_NEW,
	),
	Locale,
	getCanonicalLocales: (locales?: Locales): string[] => call("canonical", tags(locales)),
	supportedValuesOf: (key: string): string[] =>
		key === "unit" ? [...UNITS] : call("values", String(key)),
	[Symbol.toStringTag]: "Intl",
};

export { intl as Intl };
