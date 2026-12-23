import { createSubscriber } from "svelte/reactivity";
import { nativeModule } from "sveltynx/module";
import type { Calendar, Locale } from "./types.js";

export { type Calendar, CalendarIdentifier, type Locale, Weekday } from "./types.js";

const localization = nativeModule("Localization");

let update: (() => void) | undefined;
/** Runs components and effects again that asked for something that is now different. */
const subscribe = createSubscriber((changed) => {
	update = changed;
	return () => {
		update = undefined;
	};
});

/**
 * What the phone said. It takes Android some milliseconds to look a language up, and an app may ask
 * for each number that it writes. The phone tells when something here changes.
 */
const known = new Map<string, unknown>();
let isTold: boolean | undefined;

function listen(): boolean {
	try {
		localization.on("change", () => {
			known.clear();
			update?.();
		});
		return true;
	} catch {
		// A background task has no page to tell. It asks each time.
		return false;
	}
}

function ask<Value>(method: string): Value {
	subscribe();
	isTold ??= listen();
	if (known.has(method)) return known.get(method) as Value;
	const value = localization.call<Value>(method);
	if (isTold) known.set(method, value);
	return value;
}

/**
 * The languages of the phone's settings, the preferred one first. In a component or an `$effect` it
 * is state: the component follows when the user changes them.
 */
export const getLocales = (): [Locale, ...Locale[]] => ask("locales");

/** The phone's calendar, clock and time zone. It is state, as `getLocales` is. */
export const getCalendars = (): [Calendar, ...Calendar[]] => ask("calendars");
