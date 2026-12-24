const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const two = (number: number) => String(number).padStart(2, "0");

export const clock = (time: number) => {
	const date = new Date(time);
	return `${two(date.getHours())}:${two(date.getMinutes())}`;
};

const day = (date: Date) => `${date.getDate()} ${MONTHS[date.getMonth()]}`;

/** Short enough for the margin: the time for today, the day for this year, and else the month. */
export function when(time: number, now = new Date()): string {
	const date = new Date(time);
	if (date.toDateString() === now.toDateString()) return clock(time);
	if (date.getFullYear() === now.getFullYear()) return day(date);
	return `${MONTHS[date.getMonth()]} ${two(date.getFullYear() % 100)}`;
}

export const fullTime = (time: number) => `${day(new Date(time))}, ${clock(time)}`;
