import { createSubscriber } from "svelte/reactivity";
import type { Calendar, CalendarIdentifier, Locale, Weekday } from "./types.js";

export { type Calendar, CalendarIdentifier, type Locale, Weekday } from "./types.js";

declare const navigator: { languages?: readonly string[]; language?: string } | undefined;
declare const window:
	| {
			addEventListener(type: string, listener: () => void): void;
			removeEventListener(type: string, listener: () => void): void;
	  }
	| undefined;

const subscribe = createSubscriber((update) => {
	// Svelte calls it only in a browser.
	window?.addEventListener("languagechange", update);
	return () => window?.removeEventListener("languagechange", update);
});

/** Where people say how warm it is in Fahrenheit. */
const FAHRENHEIT = "AG BS BZ FM KN KY LR MH MS PW TC US VG".split(" ");
/** For browsers that do not tell the direction of a language. */
const RTL = "ar arc ckb dv fa he khw ks ps sd ug ur yi".split(" ");

/** Some of it is newer than TypeScript's own types, and a method in one browser and a field in another. */
interface About {
	getTextInfo?(): { direction?: string };
	textInfo?: { direction?: string };
	getWeekInfo?(): { firstDay: number };
	weekInfo?: { firstDay: number };
}

function read(tag: string): (Intl.Locale & About) | undefined {
	try {
		return new Intl.Locale(tag) as Intl.Locale & About;
	} catch {
		return undefined;
	}
}

function describe(languageTag: string): Locale {
	const locale = read(languageTag);
	const language = locale?.language ?? languageTag.split("-")[0] ?? "en";
	const region = locale?.region ?? null;
	const numbers = new Intl.NumberFormat(locale ? languageTag : undefined, {
		useGrouping: true,
	}).formatToParts(1234567.8);
	const part = (type: string) => numbers.find((part) => part.type === type)?.value ?? null;
	const direction =
		(locale?.getTextInfo?.() ?? locale?.textInfo)?.direction ??
		(RTL.includes(language) ? "rtl" : "ltr");
	return {
		languageTag,
		languageCode: language,
		languageScriptCode: locale?.script ?? null,
		regionCode: region,
		languageRegionCode: region,
		currencyCode: null,
		currencySymbol: null,
		languageCurrencyCode: null,
		languageCurrencySymbol: null,
		decimalSeparator: part("decimal"),
		digitGroupingSeparator: part("group"),
		textDirection: direction === "rtl" ? "rtl" : "ltr",
		measurementSystem: null,
		temperatureUnit: region ? (FAHRENHEIT.includes(region) ? "fahrenheit" : "celsius") : null,
	};
}

/**
 * The languages of the browser, the preferred one first. SvelteKit's server has no visitor to ask,
 * so there it is the server's own.
 */
export function getLocales(): [Locale, ...Locale[]] {
	subscribe();
	const languages = typeof navigator === "undefined" ? [] : (navigator.languages ?? []);
	const tags = languages.length ? languages : [new Intl.NumberFormat().resolvedOptions().locale];
	return tags.map(describe) as [Locale, ...Locale[]];
}

export function getCalendars(): [Calendar, ...Calendar[]] {
	subscribe();
	const options = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions();
	const locale = read(options.locale);
	const firstDay = (locale?.getWeekInfo?.() ?? locale?.weekInfo)?.firstDay;
	return [
		{
			calendar: options.calendar as CalendarIdentifier,
			uses24hourClock: options.hourCycle ? options.hourCycle.startsWith("h2") : null,
			// A browser counts from Monday, and Sunday is 7.
			firstWeekday: firstDay ? (((firstDay % 7) + 1) as Weekday) : null,
			timeZone: options.timeZone ?? null,
		},
	];
}
