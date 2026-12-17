/*
 * Moments for the pickers, counted in milliseconds since 1970 as `Date.now()` does. Written without
 * `Intl`, which a phone's JavaScript engine may not have.
 */

const two = (value: number) => String(value).padStart(2, "0");

/** The day of a moment where the reader is, as `2026-03-09`. */
export function shownDate(moment: number): string {
	const date = new Date(moment);
	return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The time of a moment where the reader is, as `09:05`. */
export function shownTime(moment: number): string {
	const date = new Date(moment);
	return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

/** Midnight in UTC of the day a moment falls on where the reader is: how Material counts days. */
export function toUtcDay(moment: number): number {
	const date = new Date(moment);
	return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

/** The day that Material chose, at the time of day that `moment` had. */
export function fromUtcDay(day: number, moment: number): number {
	const chosen = new Date(day);
	const next = new Date(moment);
	next.setFullYear(chosen.getUTCFullYear(), chosen.getUTCMonth(), chosen.getUTCDate());
	return next.getTime();
}
