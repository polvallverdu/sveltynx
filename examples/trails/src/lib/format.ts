import { getLocales } from "@sveltynx/localization";
import { browser } from "$app/env";

/** Where people walk in miles, for browsers, which do not say what the user measures in. */
const MILES = ["US", "LR", "MM", "GB"];
const KM_PER_MILE = 1.609344;
const FEET_PER_METER = 3.28084;

/**
 * The app's words are English, so its numbers and dates are too, in the way of the user's region.
 * The server does not know who asks, and uses kilometers. The browser corrects it.
 */
function region() {
	const locale = browser ? getLocales()[0] : undefined;
	const code = locale?.regionCode ?? "";
	const system = locale?.measurementSystem ?? null;
	return {
		tag: code ? `en-${code}` : "en-GB",
		miles: system ? system !== "metric" : MILES.includes(code),
		// The British walk in miles and climb in meters.
		feet: system ? system === "us" : MILES.includes(code) && code !== "GB",
	};
}

export interface Measure {
	value: string;
	unit: string;
}

export const inWords = ({ value, unit }: Measure) => `${value} ${unit}`;

export function distance(meters: number): Measure {
	const { tag, miles } = region();
	const far = meters / 1000 / (miles ? KM_PER_MILE : 1);
	const digits = far >= 100 ? 0 : 1;
	return {
		value: far.toLocaleString(tag, {
			minimumFractionDigits: digits,
			maximumFractionDigits: digits,
		}),
		unit: miles ? "mi" : "km",
	};
}

/** With two decimals, for a number that should move while you walk. */
export function liveDistance(meters: number): Measure {
	const { tag, miles } = region();
	const far = meters / 1000 / (miles ? KM_PER_MILE : 1);
	return {
		value: far.toLocaleString(tag, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
		unit: miles ? "mi" : "km",
	};
}

export function height(meters: number): Measure {
	const { tag, feet } = region();
	return {
		value: Math.round(feet ? meters * FEET_PER_METER : meters).toLocaleString(tag),
		unit: feet ? "ft" : "m",
	};
}

/** For a few hundred meters. Feet are rounded down, so that this never says more than it is. */
export function near(meters: number): Measure {
	const { tag, miles } = region();
	const far = miles ? Math.floor((meters * FEET_PER_METER) / 50) * 50 : Math.round(meters);
	return { value: far.toLocaleString(tag), unit: miles ? "ft" : "m" };
}

const two = (value: number) => String(value).padStart(2, "0");

/** `3:07`, in hours and minutes. */
export function duration(seconds: number): Measure {
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return { value: String(minutes), unit: "min" };
	return { value: `${Math.floor(minutes / 60)}:${two(minutes % 60)}`, unit: "h" };
}

/** `1:23:45`, as a stopwatch shows it. */
export function clock(seconds: number): string {
	const whole = Math.floor(seconds);
	const minutes = Math.floor(whole / 60);
	return `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(whole % 60)}`;
}

/** Minutes for a kilometer or a mile. */
export function pace(seconds: number, meters: number): Measure {
	const { miles } = region();
	const unit = miles ? "/mi" : "/km";
	// The first steps say nothing about a hike.
	if (meters < 50) return { value: "–", unit };
	const each = Math.round((seconds / meters) * 1000 * (miles ? KM_PER_MILE : 1));
	return { value: `${Math.floor(each / 60)}:${two(each % 60)}`, unit };
}

export const day = (time: number) =>
	new Date(time).toLocaleDateString(region().tag, {
		weekday: "short",
		day: "numeric",
		month: "short",
	});

/** `23 January`, for a day that is weeks away. */
export const date = (time: number) =>
	new Date(time).toLocaleDateString(region().tag, { day: "numeric", month: "long" });

export const longDay = (time: number) =>
	new Date(time).toLocaleString(region().tag, {
		weekday: "long",
		day: "numeric",
		month: "long",
		hour: "numeric",
		minute: "2-digit",
	});

export const time = (at: number) =>
	new Date(at).toLocaleTimeString(region().tag, { hour: "numeric", minute: "2-digit" });
