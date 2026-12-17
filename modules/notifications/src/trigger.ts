import type { NativeValue } from "sveltynx/module";
import type { NotificationTriggerInput } from "./types.js";

const FIELDS: Record<string, string[]> = {
	daily: ["hour", "minute"],
	weekly: ["weekday", "hour", "minute"],
	monthly: ["day", "hour", "minute"],
	yearly: ["month", "day", "hour", "minute"],
	timeInterval: ["seconds"],
};
const RANGES: Record<string, [number, number]> = {
	month: [0, 11],
	weekday: [1, 7],
	hour: [0, 23],
	minute: [0, 59],
};

/** Says what is wrong with a trigger before it gets to the phone, and makes it plain values. */
export function parseTrigger(
	trigger: NotificationTriggerInput,
): { [key: string]: NativeValue } | null {
	if (trigger === null) return null;
	if (trigger === undefined) {
		throw new TypeError(
			"Encountered an `undefined` notification trigger. If you want to trigger the notification immediately, pass in an explicit `null` value.",
		);
	}
	const given = trigger as unknown as Record<string, NativeValue>;
	const { type } = given;
	if (type === undefined && typeof given.channelId === "string") {
		return { type: "channel", channelId: given.channelId };
	}
	if (type === "calendar") return { ...given, repeats: !!given.repeats };
	if (type === "date") {
		const { date, ...rest } = given;
		const timestamp = Number(date);
		if (Number.isNaN(timestamp)) throw new TypeError("The date parameter should be a date");
		return { ...rest, timestamp };
	}
	const fields = typeof type === "string" ? FIELDS[type] : undefined;
	if (!fields) {
		throw new TypeError(
			"The `trigger` object you provided is invalid. It needs to contain a `type` or `channelId` entry.",
		);
	}
	for (const field of fields) {
		const value = given[field];
		if (value === undefined) throw new TypeError(`The ${field} parameter needs to be present`);
		if (typeof value !== "number") {
			throw new TypeError(`The ${field} parameter should be a number`);
		}
		if (field === "day") checkDay(value, given.month as number | undefined);
		const [least, most] = RANGES[field] ?? [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY];
		if (value < least || value > most) {
			throw new RangeError(
				`The ${field} parameter needs to be between ${least} and ${most}. Found: ${value}`,
			);
		}
	}
	return type === "timeInterval" ? { ...given, repeats: !!given.repeats } : given;
}

function checkDay(day: number, month = 0): void {
	// 2000 had a February 29.
	const days = new Date(2000, month + 1, 0).getDate();
	if (day < 1 || day > days) {
		throw new RangeError(
			`The day parameter for month ${month} must be between 1 and ${days}. Found: ${day}`,
		);
	}
}
