import { expect, test } from "bun:test";
import { CalendarIdentifier, getCalendars, getLocales, Weekday } from "../src/web.js";

const browse = (languages: string[]) =>
	Object.defineProperty(globalThis, "navigator", { value: { languages }, configurable: true });

test("describes each language of the browser", () => {
	browse(["de-AT", "ar", "en-US"]);
	const [german, arabic, american] = getLocales();
	expect(german).toMatchObject({
		languageTag: "de-AT",
		languageCode: "de",
		languageScriptCode: null,
		regionCode: "AT",
		decimalSeparator: ",",
		digitGroupingSeparator: "\u00a0",
		textDirection: "ltr",
		temperatureUnit: "celsius",
		currencyCode: null,
		measurementSystem: null,
	});
	expect(arabic).toMatchObject({ regionCode: null, textDirection: "rtl", temperatureUnit: null });
	expect(american?.temperatureUnit).toBe("fahrenheit");
});

test("a tag that Intl does not take still has a language", () => {
	browse(["en-GB-oed"]);
	expect(getLocales()[0]).toMatchObject({ languageTag: "en-GB-oed", languageCode: "en" });
});

test("a server has no visitor, and still an answer", () => {
	Object.defineProperty(globalThis, "navigator", { value: undefined, configurable: true });
	expect(getLocales()).toHaveLength(1);
});

test("tells the calendar", () => {
	const [calendar] = getCalendars();
	expect(calendar.calendar).toBe(CalendarIdentifier.GREGORY);
	expect(typeof calendar.uses24hourClock).toBe("boolean");
	expect(calendar.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
	expect([null, Weekday.SUNDAY, Weekday.MONDAY, Weekday.SATURDAY]).toContain(calendar.firstWeekday);
});
