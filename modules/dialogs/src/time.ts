/**
 * A picker shows what a clock on the wall shows, so between JavaScript and the phone goes exactly
 * that, as the text an HTML field has: `2026-12-17`, `09:40` or `2026-12-17T09:40`. Neither side
 * has to know the other's time zone rules, and texts of one kind compare like the times they are.
 */
import type { PickerOptions } from "./types.js";

export type Mode = "date" | "time" | "datetime";

const pad = (number: number, length = 2) => String(number).padStart(length, "0");

/**
 * A `Date` as the text that an HTML field of this type has, in the time zone of the phone or
 * browser: `2026-12-17`, `09:40` or `2026-12-17T09:40`. `toISOString()` would give it in UTC, which
 * can be another day.
 */
export function toLocalText(date: Date, mode: Mode = "datetime"): string {
	const day = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
	const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
	return mode === "date" ? day : mode === "time" ? time : `${day}T${time}`;
}

/**
 * The other way around. A day without a time is its start. A time without a day is on the day of
 * `day`, or today. Null if the text is not one of the three.
 */
export function fromLocalText(text: string, day: Date = new Date()): Date | null {
	const match = /^(?:(\d{4})-(\d\d)-(\d\d))?(?:(?:^|T)(\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?)?$/.exec(
		text,
	);
	if (!match || !text) return null;
	const part = (index: number, other: number) => Number(match[index] ?? other);
	const year = part(1, day.getFullYear());
	const month = part(2, day.getMonth() + 1) - 1;
	const date = part(3, day.getDate());
	const [hours, minutes] = [part(4, 0), part(5, 0)];
	const result = moment(year, month, date, hours, minutes);
	const isReal =
		result.getMonth() === month && result.getDate() === date && hours < 24 && minutes < 60;
	return isReal ? result : null;
}

/**
 * `new Date(year, month, …)`, with the same answer everywhere when the clock changes: an hour that it
 * skips becomes the one after, and of an hour that comes twice it is the first. The phone's engine
 * takes the one before, and the second.
 */
function moment(year: number, month: number, date: number, hours: number, minutes: number): Date {
	const result = new Date(year, month, date, hours, minutes);
	// The constructor takes the year 26 for 1926.
	if (year < 100) result.setFullYear(year, month, date);
	const offset = (days: number) =>
		new Date(result.getTime() + days * 86_400_000).getTimezoneOffset();
	if (offset(-1) === offset(1)) return result;
	const withOffset = (minutesToUtc: number) =>
		new Date(Date.UTC(year, month, date, hours, minutes + minutesToUtc));
	const shows = (time: Date) => time.getHours() === hours && time.getMinutes() === minutes;
	const [first, second] = [withOffset(offset(-1)), withOffset(offset(1))];
	return shows(first) || !shows(second) ? first : second;
}

/** What a picker gets: texts, with the value between the limits. */
export interface Question {
	mode: Mode;
	value: string;
	minimum: string | null;
	maximum: string | null;
}

export function question(mode: Mode, { value, minimumDate, maximumDate }: PickerOptions): Question {
	for (const date of [value, minimumDate, maximumDate]) {
		if (date && Number.isNaN(date.getTime())) throw new RangeError("A picker got an invalid Date");
	}
	const minimum = minimumDate ? toLocalText(minimumDate, mode) : null;
	const maximum = maximumDate ? toLocalText(maximumDate, mode) : null;
	if (minimum && maximum && minimum > maximum) {
		throw new RangeError(
			`The first ${mode} that can be chosen, ${minimum}, is after the last, ${maximum}`,
		);
	}
	const limits = { minimum, maximum };
	return { mode, value: within(toLocalText(value ?? new Date(), mode), limits), ...limits };
}

export function within(
	text: string,
	{ minimum, maximum }: Pick<Question, "minimum" | "maximum">,
): string {
	if (minimum && text < minimum) return minimum;
	return maximum && text > maximum ? maximum : text;
}

/** The moment that the user chose. `text` is the picker's answer. */
export function answer({ mode, value, ...limits }: Question, text: string, before?: Date | null) {
	// When summer ends an hour comes twice, and the text would give the first one.
	if (before && mode !== "date" && text === value && text === toLocalText(before, mode)) {
		return new Date(Math.floor(before.getTime() / 60_000) * 60_000);
	}
	// Android's clock lets the user choose any hour.
	return fromLocalText(within(text, limits), before ?? undefined);
}
