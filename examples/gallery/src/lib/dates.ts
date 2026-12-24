const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const two = (number: number) => String(number).padStart(2, "0");

/** The time for today, and the day for anything older. The phone's engine has no `Intl`. */
export function when(date: Date, now = new Date()) {
	if (date.toDateString() === now.toDateString()) {
		return `${two(date.getHours())}:${two(date.getMinutes())}`;
	}
	const day = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
	return date.getFullYear() === now.getFullYear() ? day : `${day} ${date.getFullYear()}`;
}
