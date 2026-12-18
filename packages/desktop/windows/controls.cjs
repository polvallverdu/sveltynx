// The Windows host's `controls`: controls.node, built by `sveltynx desktop`, plus what Node can answer
// by itself. native.cjs and shell.cjs use the same names as the macOS addon.
const os = require("node:os");
const { join } = require("node:path");

const addon = require(process.env.SVELTYNX_WINDOWS_ADDON ?? join(__dirname, "controls.node"));

// Regions that measure in miles and Fahrenheit, as Unicode CLDR lists them.
const imperial = new Set(["US", "LR", "MM"]);
const fahrenheit = new Set(["US", "BS", "BZ", "KY", "PW", "LR", "FM", "MH"]);

function describeLocale(tag) {
	const locale = new Intl.Locale(tag).maximize();
	const region = locale.region ?? null;
	const currency = region ? currencyForRegion(region) : null;
	const parts = new Intl.NumberFormat(tag).formatToParts(12345.6);
	const symbol = currency
		? (new Intl.NumberFormat(tag, { style: "currency", currency, currencyDisplay: "narrowSymbol" })
				.formatToParts(0)
				.find((part) => part.type === "currency")?.value ?? null)
		: null;
	return {
		languageTag: tag,
		languageCode: locale.language ?? null,
		languageScriptCode: locale.script ?? null,
		regionCode: region,
		languageRegionCode: region,
		currencyCode: currency,
		currencySymbol: symbol,
		languageCurrencyCode: currency,
		languageCurrencySymbol: symbol,
		decimalSeparator: parts.find((part) => part.type === "decimal")?.value ?? ".",
		digitGroupingSeparator: parts.find((part) => part.type === "group")?.value ?? null,
		textDirection: locale.getTextInfo?.().direction ?? locale.textInfo?.direction ?? "ltr",
		measurementSystem: region ? (imperial.has(region) ? "us" : "metric") : null,
		temperatureUnit: region ? (fahrenheit.has(region) ? "fahrenheit" : "celsius") : null,
	};
}

// Intl has no region-to-currency table, so the common ones are listed and the rest fall back to null.
const currencies = {
	US: "USD", GB: "GBP", JP: "JPY", CN: "CNY", IN: "INR", CA: "CAD", AU: "AUD", CH: "CHF", SE: "SEK",
	NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK", HU: "HUF", BR: "BRL", MX: "MXN", KR: "KRW", RU: "RUB",
	TR: "TRY", ZA: "ZAR", NZ: "NZD", SG: "SGD", HK: "HKD", TW: "TWD", IL: "ILS", AR: "ARS", CL: "CLP",
	CO: "COP", ID: "IDR", TH: "THB", VN: "VND", PH: "PHP", MY: "MYR", AE: "AED", SA: "SAR", EG: "EGP",
};
const euro = "AT BE CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES HR AD MC SM VA ME XK".split(" ");
function currencyForRegion(region) {
	return currencies[region] ?? (euro.includes(region) ? "EUR" : null);
}

function readLocalization() {
	const options = Intl.DateTimeFormat().resolvedOptions();
	const tags = [options.locale];
	const hour = new Intl.DateTimeFormat(options.locale, { hour: "numeric" }).resolvedOptions();
	const week = new Intl.Locale(options.locale).getWeekInfo?.() ?? new Intl.Locale(options.locale).weekInfo;
	return JSON.stringify({
		locales: tags.map(describeLocale),
		calendars: [
			{
				calendar: options.calendar ?? null,
				uses24hourClock: hour.hourCycle ? hour.hourCycle === "h23" || hour.hourCycle === "h24" : null,
				// Intl counts Monday as 1 and Sunday as 7; the app counts Sunday as 1.
				firstWeekday: week ? (week.firstDay % 7) + 1 : 1,
				timeZone: options.timeZone,
			},
		],
	});
}

function readDevice() {
	const [major, minor, build] = os.release().split(".");
	const arch = { x64: "x86_64", arm64: "arm64", ia32: "x86" }[process.arch] ?? process.arch;
	return JSON.stringify({
		isDevice: true,
		brand: null,
		manufacturer: null,
		modelId: null,
		deviceType: 3,
		totalMemory: os.totalmem(),
		supportedCpuArchitectures: [arch],
		osName: "Windows",
		// Windows 11 still reports 10.0; its builds start at 22000.
		osVersion: `${Number(build) >= 22000 ? 11 : major}.${minor}.${build}`,
		osBuildId: build ?? null,
		osInternalBuildId: os.release(),
		deviceName: os.hostname(),
	});
}

function readNetwork() {
	const found = Object.entries(os.networkInterfaces()).flatMap(([name, addresses]) =>
		(addresses ?? [])
			.filter((address) => !address.internal && address.family === "IPv4")
			.map((address) => ({ name, address: address.address })),
	);
	const primary = found[0];
	const type = !primary
		? "NONE"
		: /wi-?fi|wlan|wireless/i.test(primary.name)
			? "WIFI"
			: /ethernet|lan/i.test(primary.name)
				? "ETHERNET"
				: "OTHER";
	return JSON.stringify({ type, connected: Boolean(primary), ip: primary?.address ?? "0.0.0.0" });
}

module.exports = {
	// N-API defines the addon's methods as non-enumerable, so a spread would miss them.
	...Object.fromEntries(Object.getOwnPropertyNames(addon).map((name) => [name, addon[name]])),
	platform: "win32",
	readLocalization,
	readDevice,
	readNetwork,
	readUptime: () => Math.round(os.uptime() * 1000),
	readMemoryLimit: () => os.totalmem(),
};
