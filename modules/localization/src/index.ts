import { createSubscriber } from "svelte/reactivity";
import { nativeModule } from "sveltynx/module";
import type { Calendar, Locale } from "./types.js";

export { type Calendar, CalendarIdentifier, type Locale, Weekday } from "./types.js";

const localization = nativeModule("Localization");

/** Runs components and effects again that asked for something that is now different. */
const subscribe = createSubscriber((update) => {
	const subscription = localization.on("change", update);
	return () => subscription.remove();
});

/**
 * The languages of the phone's settings, the preferred one first. In a component or an `$effect` it
 * is state: the component follows when the user changes them.
 */
export function getLocales(): [Locale, ...Locale[]] {
	subscribe();
	return localization.call("locales");
}

/** The phone's calendar, clock and time zone. It is state, as `getLocales` is. */
export function getCalendars(): [Calendar, ...Calendar[]] {
	subscribe();
	return localization.call("calendars");
}
