import { expect, test } from "bun:test";
import fs from "node:fs";
import vm from "node:vm";

/**
 * Our `Intl` in front of the script that `IntlModule.swift` runs on an iPhone, in Bun. Bun has the
 * same engine as iOS, and its own `Intl` says what is right.
 */
const swift = fs.readFileSync(
	new URL("../../ios/Sources/Sveltynx/IntlModule.swift", import.meta.url),
	"utf8",
);
const phone = vm.runInThisContext(swift.split('#"""')[1]?.split('"""#')[0] as string);
const calls: string[] = [];
Object.assign(globalThis, {
	lynx: {
		__globalProps: { platform: "ios", locale: "de-DE" },
		module: () => ({
			invoke(way: string, _: string, method: string, args: unknown[]) {
				if (way !== "call") return true;
				calls.push(method);
				try {
					// What goes over the bridge is plain data.
					const [own, ...copy] = [null, ...JSON.parse(JSON.stringify(args))];
					const value = JSON.parse(JSON.stringify(phone[method](...copy) ?? own));
					return { value };
				} catch (error) {
					const { name, message } = error as Error;
					return { error: { code: name === "RangeError" ? name : "ERR_INTL", message } };
				}
			},
		}),
	},
});
const { updateGlobalProps } = await import("../src/shell.js");
const { Intl: Ours } = (await import("../src/globals/intl.js")) as unknown as { Intl: typeof Intl };

const VALUES = [0, -0, 1, 1234.5, -1234567.891, 0.256, 1e21, Number.NaN, Number.POSITIVE_INFINITY];
const NUMBERS: Intl.NumberFormatOptions[] = [
	{},
	{ style: "currency", currency: "eur" },
	{ style: "currency", currency: "JPY", currencyDisplay: "name" },
	{ style: "currency", currency: "USD", currencySign: "accounting", signDisplay: "always" },
	{ style: "percent", maximumFractionDigits: 1 },
	{ style: "unit", unit: "kilometer-per-hour", unitDisplay: "long" },
	{ notation: "compact", compactDisplay: "long" },
	{ maximumSignificantDigits: 3, useGrouping: false },
	{ minimumFractionDigits: 4, minimumIntegerDigits: 3 },
];

test("numbers are what the engine's own Intl makes of them", () => {
	for (const locale of ["de-DE", "en-IN", "ar-EG", "fr"]) {
		for (const options of NUMBERS) {
			const [ours, real] = [
				new Ours.NumberFormat(locale, options),
				new Intl.NumberFormat(locale, options),
			];
			expect(VALUES.map(ours.format)).toEqual(VALUES.map(real.format));
			expect(ours.formatToParts(-1234.5)).toEqual(real.formatToParts(-1234.5));
			expect(ours.resolvedOptions()).toEqual(real.resolvedOptions());
		}
	}
	const exact = new Ours.NumberFormat("en");
	expect(exact.format(12345678901234567890n)).toBe("12,345,678,901,234,567,890");
	expect(String(exact)).toBe("[object Intl.NumberFormat]");
});

test("dates are what the engine's own Intl makes of them", () => {
	const date = new Date(Date.UTC(2026, 11, 17, 15, 4, 5, 678));
	const plain = (text: string) => text.replace(/ /g, " ");
	for (const locale of ["de-DE", "en-US", "ja-JP", "fa-IR"]) {
		for (const options of [
			{},
			{ dateStyle: "full", timeStyle: "short", timeZone: "Asia/Tokyo" },
			{ weekday: "long", hour: "2-digit", hour12: true },
			{ month: "narrow", timeZoneName: "long", hourCycle: "h23", hour: "numeric" },
			{ second: "numeric", fractionalSecondDigits: 2 },
		] as Intl.DateTimeFormatOptions[]) {
			const [ours, real] = [
				new Ours.DateTimeFormat(locale, options),
				new Intl.DateTimeFormat(locale, options),
			];
			expect(ours.format(date)).toBe(plain(real.format(date)));
			expect(ours.formatToParts(date).map(({ value }) => value)).toEqual(
				real.formatToParts(date).map(({ value }) => plain(value)),
			);
			expect(ours.formatRange(date, new Date(+date + 1e9))).toBe(
				plain(real.formatRange(date, new Date(+date + 1e9))),
			);
			expect(ours.resolvedOptions()).toEqual(real.resolvedOptions());
		}
	}
	expect(() => new Ours.DateTimeFormat().format(new Date(Number.NaN))).toThrow(RangeError);
	expect(Ours.DateTimeFormat().resolvedOptions().timeZone).toBe(
		Intl.DateTimeFormat().resolvedOptions().timeZone,
	);
});

test("words are what the engine's own Intl makes of them", () => {
	const all = (scope: typeof Intl) => [
		["en", "pl", "ar"].map((locale) =>
			[0, 1, 2, 3, 5, 11, 1.5].map((count) => new scope.PluralRules(locale).select(count)),
		),
		new scope.PluralRules("en", { type: "ordinal" }).select(22),
		new scope.PluralRules("en", { minimumFractionDigits: 1 }).select(1),
		new scope.RelativeTimeFormat("de", { numeric: "auto" }).format(-1, "days"),
		new scope.RelativeTimeFormat("en").format(-0, "week"),
		new scope.RelativeTimeFormat("en").formatToParts(1234, "hour"),
		new scope.ListFormat("es").format(["Juan", "Isabel"]),
		new scope.ListFormat("en", { type: "disjunction" }).formatToParts(["a", "and", "c"]),
		["ä", "z", "a"].sort(new scope.Collator("sv").compare),
		["a10", "a9", "A9"].sort(new scope.Collator("en", { numeric: true }).compare),
		new scope.Collator("de", { sensitivity: "base" }).compare("Ä", "a"),
		new scope.DisplayNames("de", { type: "language" }).of("pt-BR"),
		new scope.DisplayNames("de", { type: "region", fallback: "none" }).of("QX"),
		scope.getCanonicalLocales(["EN-us", "iw"]),
		scope.NumberFormat.supportedLocalesOf(["de-AT", "xx"]),
	];
	expect(all(Ours)).toEqual(all(Intl));
});

test("Intl.Locale takes a tag apart", () => {
	const look = (scope: typeof Intl) => {
		const locale = new scope.Locale("zh-hant-tw-u-nu-latn", { calendar: "roc", hourCycle: "h23" });
		const { baseName, language, script, region, calendar, hourCycle, numberingSystem } = locale;
		return [
			[baseName, language, script, region, calendar, hourCycle, numberingSystem],
			String(locale),
			String(new scope.Locale("ar").maximize()),
			String(new scope.Locale("en-Latn-US").minimize()),
			new scope.NumberFormat(new scope.Locale("de")).format(1.5),
		];
	};
	expect(look(Ours)).toEqual(look(Intl));
	expect(new Ours.Locale("ar")).toMatchObject({ language: "ar" });
});

test("a wrong option throws what it throws in a browser", () => {
	const wrong: ((scope: typeof Intl) => unknown)[] = [
		(scope) => new scope.NumberFormat("de_DE"),
		(scope) => new scope.NumberFormat("en", { style: "currency" }),
		(scope) => new scope.NumberFormat("en", { style: "unit", unit: "parsec" }),
		(scope) => new scope.NumberFormat("en", { style: "money" as never }),
		(scope) => new scope.NumberFormat("en", { maximumFractionDigits: 101 }),
		(scope) => new scope.NumberFormat("en", { minimumFractionDigits: 3, maximumFractionDigits: 2 }),
		(scope) => new scope.DateTimeFormat("en", { timeZone: "Mars/Base" }),
		(scope) => new scope.DateTimeFormat("en", { dateStyle: "long", month: "long" }),
		(scope) => new scope.DisplayNames("en", {} as never),
		(scope) => new scope.RelativeTimeFormat("en").format(1, "parsec" as never),
		(scope) => new scope.RelativeTimeFormat("en").format(Number.NaN, "day"),
		(scope) => new scope.ListFormat("en").format([1] as never),
		(scope) => (scope.PluralRules as never as () => void)(),
		(scope) => scope.supportedValuesOf("planets" as never),
	];
	const classOf = (body: () => unknown) => {
		try {
			return `nothing: ${body()}`;
		} catch (error) {
			return (error as Error).constructor.name;
		}
	};
	for (const body of wrong) {
		expect([String(body), classOf(() => body(Ours))]).toEqual([
			String(body),
			classOf(() => body(Intl)),
		]);
	}
});

test("the same options share one native formatter", () => {
	calls.length = 0;
	for (let row = 0; row < 100; row++) {
		new Ours.NumberFormat("nl", { style: "currency", currency: "EUR" }).format(row);
	}
	expect(calls.filter((name) => name === "make")).toHaveLength(1);
	expect(calls).toHaveLength(101);
});

test("without a locale it is the phone's, also after a change", () => {
	expect(new Ours.NumberFormat().format(1.5)).toBe("1,5");
	updateGlobalProps({ locale: "en-US" });
	expect(new Ours.NumberFormat().format(1.5)).toBe("1.5");
	expect(new Ours.NumberFormat(["xx", "fr"]).resolvedOptions().locale).toBe("fr");
});

test("the methods of values are what the engine's own are", async () => {
	const date = new Date(Date.UTC(2026, 11, 17, 15, 4, 5));
	const utc = { timeZone: "UTC" };
	const run = () => [
		(1234.5).toLocaleString("de-DE", { style: "currency", currency: "EUR" }),
		12345678901234567890n.toLocaleString("en"),
		date.toLocaleString("de-DE", utc),
		date.toLocaleDateString("es", utc),
		date.toLocaleDateString("en-US", { ...utc, hour: "numeric" }),
		date.toLocaleDateString("en-US", { ...utc, month: "long" }),
		date.toLocaleTimeString("en-US", utc),
		date.toLocaleTimeString("en-US", { ...utc, timeStyle: "short" }),
		new Date(Number.NaN).toLocaleString("de"),
		[1234.5, null, date].toLocaleString("de-DE", utc as never),
		["z", "ä", "a"].sort((a, b) => a.localeCompare(b, "sv")).join(),
		"a".localeCompare("A", "en", { sensitivity: "base" }),
	];
	const plain = (list: unknown[]) => list.map((text) => String(text).replace(/\u202f/g, " "));
	const real = plain(run());
	const kept = [Number, BigInt, Date, String, Array].map(({ prototype }) => ({
		prototype,
		own: Object.getOwnPropertyDescriptors(prototype) as PropertyDescriptorMap,
	}));
	const { install } = await import("../src/globals/locale-methods.js");
	install();
	try {
		calls.length = 0;
		expect(plain(run())).toEqual(real);
		expect(calls).toContain("compare");
		expect(() => date.toLocaleDateString("de", { timeStyle: "short" })).toThrow(TypeError);
	} finally {
		for (const { prototype, own } of kept) Object.defineProperties(prototype, own);
	}
});

test("normalize takes letters apart and puts them together, as the engine's own does", async () => {
	const real = String.prototype.normalize;
	const { install } = await import("../src/globals/normalize.js");
	install();
	const ours = String.prototype.normalize;
	// The phone's script runs here too, and has to find the engine's own.
	Object.defineProperty(String.prototype, "normalize", { value: real });
	expect(ours).not.toBe(real);
	calls.length = 0;
	for (const text of ["café", "Ångström ﬁ ①", "Việt Nam", "한국어", "ạ̇", "q̣̇"]) {
		for (const form of ["NFC", "NFD", "NFKC", "NFKD"]) {
			expect(ours.call(text, form)).toBe(text.normalize(form));
		}
		expect(ours.call(text)).toBe(text.normalize());
	}
	expect(ours.call("Crème Brûlée", "NFD").replace(/[̀-ͯ]/g, "")).toBe("Creme Brulee");
	const { length } = calls;
	expect(ours.call("plain", "NFD")).toBe("plain");
	expect(calls).toHaveLength(length);
	expect(() => ours.call("é", "nfd")).toThrow(RangeError);
});
