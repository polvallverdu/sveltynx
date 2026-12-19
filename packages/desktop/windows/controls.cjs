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
	US: "USD",
	GB: "GBP",
	JP: "JPY",
	CN: "CNY",
	IN: "INR",
	CA: "CAD",
	AU: "AUD",
	CH: "CHF",
	SE: "SEK",
	NO: "NOK",
	DK: "DKK",
	PL: "PLN",
	CZ: "CZK",
	HU: "HUF",
	BR: "BRL",
	MX: "MXN",
	KR: "KRW",
	RU: "RUB",
	TR: "TRY",
	ZA: "ZAR",
	NZ: "NZD",
	SG: "SGD",
	HK: "HKD",
	TW: "TWD",
	IL: "ILS",
	AR: "ARS",
	CL: "CLP",
	CO: "COP",
	ID: "IDR",
	TH: "THB",
	VN: "VND",
	PH: "PHP",
	MY: "MYR",
	AE: "AED",
	SA: "SAR",
	EG: "EGP",
};
const euro = "AT BE CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES HR AD MC SM VA ME XK".split(
	" ",
);
function currencyForRegion(region) {
	return currencies[region] ?? (euro.includes(region) ? "EUR" : null);
}

function readLocalization() {
	const options = Intl.DateTimeFormat().resolvedOptions();
	const tags = [options.locale];
	const hour = new Intl.DateTimeFormat(options.locale, { hour: "numeric" }).resolvedOptions();
	const week =
		new Intl.Locale(options.locale).getWeekInfo?.() ?? new Intl.Locale(options.locale).weekInfo;
	return JSON.stringify({
		locales: tags.map(describeLocale),
		calendars: [
			{
				calendar: options.calendar ?? null,
				uses24hourClock: hour.hourCycle
					? hour.hourCycle === "h23" || hour.hourCycle === "h24"
					: null,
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

// expo-web-browser on Windows: the system browser, as Google asks of sign-in on the desktop. A page
// opens and the call answers "opened", as on Android. A sign-in session waits for its redirect: a
// custom scheme is registered for this user and comes back to this instance through Lynxtron's
// single-instance lock (launcher.cjs calls deliverLink), and a loopback http redirect is answered by a
// server of the session's own.
const sessions = new Map();

function lynxtron() {
	return require("lynxtron");
}

function schemeOf(address) {
	const match = /^([a-z][a-z0-9+.-]+):/i.exec(address ?? "");
	return match ? match[1].toLowerCase() : null;
}

function finish(kind, answer) {
	const session = sessions.get(kind);
	if (!session) return false;
	sessions.delete(kind);
	session.server?.close();
	session.callback(null, JSON.stringify(answer));
	return true;
}

/** Waits on the loopback address an http redirect names, for the one request that brings the answer. */
function listen(kind, redirect, callback) {
	const { createServer } = require("node:http");
	const server = createServer((request, response) => {
		const url = new URL(request.url ?? "/", redirect);
		if (url.pathname !== redirect.pathname) {
			response.writeHead(404).end();
			return;
		}
		response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
		response.end(
			"<!doctype html><title>Signed in</title><p>You can close this window and return to the app.</p>",
		);
		finish(kind, { type: "success", url: url.toString() });
	});
	server.on("error", (error) => {
		if (sessions.get(kind)?.server === server) sessions.delete(kind);
		callback(`Could not listen on ${redirect.host}: ${error.message}`);
	});
	server.listen(Number(redirect.port) || 80, redirect.hostname);
	return server;
}

function openBrowserWindow(_window, json, callback) {
	const { url, auth, redirect } = JSON.parse(json);
	const kind = auth ? "auth" : "browser";
	let target;
	try {
		target = new URL(url);
	} catch {
		callback("Expected a URL");
		return;
	}
	if (target.protocol !== "https:" && target.protocol !== "http:") {
		callback("The browser opens http and https URLs");
		return;
	}
	if (auth) {
		if (sessions.has(kind)) {
			callback(null, JSON.stringify({ type: "locked" }));
			return;
		}
		const session = { callback };
		let back;
		try {
			back = new URL(redirect);
		} catch {
			callback("Expected a redirect URL");
			return;
		}
		if (back.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(back.hostname)) {
			session.server = listen(kind, back, callback);
		} else {
			session.scheme = schemeOf(redirect);
			// The executable, and in development the app's folder it runs, as Electron documents it.
			const app = lynxtron().app;
			const args = app.isPackaged === false || process.defaultApp ? [process.argv[1]] : [];
			if (!app.setAsDefaultProtocolClient(session.scheme, process.execPath, args)) {
				callback(`Could not register ${session.scheme}: for the sign-in redirect`);
				return;
			}
		}
		sessions.set(kind, session);
	}
	lynxtron()
		.shell.openExternal(target.toString())
		.then(
			() => auth || callback(null, JSON.stringify({ type: "opened" })),
			(error) => {
				if (auth) {
					sessions.get(kind)?.server?.close();
					sessions.delete(kind);
				}
				callback(`Could not open the browser: ${error.message}`);
			},
		);
}

function closeBrowserWindow(auth) {
	// The system browser stays open: what ends is the app's wait for it.
	if (auth) finish("auth", { type: "dismiss" });
}

/** A link this instance was handed, by Windows or by a second instance: true when a sign-in took it. */
function deliverLink(url) {
	const session = sessions.get("auth");
	if (!session?.scheme || schemeOf(url) !== session.scheme) return false;
	return finish("auth", { type: "success", url });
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
	openBrowserWindow,
	closeBrowserWindow,
	deliverLink,
};
