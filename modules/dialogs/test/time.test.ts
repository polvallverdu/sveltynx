import { afterAll, expect, test } from "bun:test";
import { answer, fromLocalText, question, toLocalText } from "../src/time.js";

const before = process.env.TZ;
afterAll(() => {
	process.env.TZ = before;
});
const ZONES = [
	"UTC",
	"Europe/Madrid",
	"America/New_York",
	"Pacific/Kiritimati",
	"America/Sao_Paulo",
];
const read = (text: string, day?: Date) => fromLocalText(text, day) as Date;

test.each(ZONES)("a text is the same after a Date in %s", (zone) => {
	process.env.TZ = zone;
	for (const text of [
		"2026-12-17T23:59",
		"2026-12-18T00:00",
		"2024-02-29T12:00",
		"1969-12-31T23:30",
		"0026-01-01T00:00",
	]) {
		expect(toLocalText(read(text))).toBe(text);
	}
	expect(toLocalText(read("2026-12-31"), "date")).toBe("2026-12-31");
	expect(toLocalText(read("00:05"), "time")).toBe("00:05");
});

test("a day is the one on the phone, not the one in UTC", () => {
	process.env.TZ = "Europe/Madrid";
	const day = read("2026-12-17");
	expect(day.toISOString()).toBe("2026-12-16T23:00:00.000Z");
	expect(toLocalText(day, "date")).toBe("2026-12-17");
	process.env.TZ = "America/New_York";
	expect(toLocalText(new Date("2026-12-18T03:00:00Z"), "date")).toBe("2026-12-17");
});

test("the hour that summer skips becomes the next one, and the one that comes twice the first", () => {
	process.env.TZ = "Europe/Madrid";
	expect(toLocalText(read("2026-03-29T02:30"))).toBe("2026-03-29T03:30");
	expect(read("2026-10-25T02:30").toISOString()).toBe("2026-10-25T00:30:00.000Z");
	// Midnight itself is skipped here.
	process.env.TZ = "America/Sao_Paulo";
	expect(toLocalText(read("2018-11-04"))).toBe("2018-11-04T01:00");
});

test.each(ZONES)(
	"a text is the moment that the standard says, around each change of the clock in %s",
	(zone) => {
		process.env.TZ = zone;
		for (const [year, month] of [
			[2026, 2],
			[2026, 9],
			[2026, 10],
			[2018, 1],
			[2018, 10],
		] as const) {
			for (let quarter = 0; quarter < 31 * 96; quarter++) {
				const [day, hours, minutes] = [
					1 + Math.floor(quarter / 96),
					(quarter % 96) >> 2,
					(quarter % 4) * 15,
				];
				const wanted = new Date(year, month, day, hours, minutes);
				if (wanted.getMonth() !== month) continue;
				const pad = (number: number) => String(number).padStart(2, "0");
				const text = `${year}-${pad(month + 1)}-${pad(day)}T${pad(hours)}:${pad(minutes)}`;
				expect(read(text).getTime()).toBe(wanted.getTime());
			}
		}
	},
);

test("an answer without a change keeps the second of two equal hours", () => {
	process.env.TZ = "Europe/Madrid";
	const second = new Date("2026-10-25T01:30:45.500Z");
	const asked = question("datetime", { value: second });
	expect(asked.value).toBe("2026-10-25T02:30");
	expect(answer(asked, asked.value, second)?.toISOString()).toBe("2026-10-25T01:30:00.000Z");
});

test("a time is on the day of the value", () => {
	process.env.TZ = "Europe/Madrid";
	const value = read("2026-03-29T23:55");
	expect(toLocalText(answer(question("time", { value }), "00:05", value) as Date)).toBe(
		"2026-03-29T00:05",
	);
});

test("refuses what is no time", () => {
	for (const text of [
		"",
		"T",
		"now",
		"2026-02-30",
		"2026-13-01",
		"24:00",
		"12:60",
		"2026-12-17T",
	]) {
		expect(fromLocalText(text)).toBeNull();
	}
	expect(() => question("date", { value: new Date(Number.NaN) })).toThrow("invalid Date");
});

test("keeps the value and the answer within the limits", () => {
	const limits = { minimumDate: read("2026-12-10T18:00"), maximumDate: read("2026-12-20T01:00") };
	expect(question("date", { ...limits, value: read("2026-12-10T01:00") }).value).toBe("2026-12-10");
	expect(question("datetime", { ...limits, value: read("2027-01-01") }).value).toBe(
		"2026-12-20T01:00",
	);
	const asked = question("datetime", { ...limits, value: read("2026-12-15") });
	expect(toLocalText(answer(asked, "2026-12-10T09:00") as Date)).toBe("2026-12-10T18:00");
	expect(() =>
		question("date", { minimumDate: limits.maximumDate, maximumDate: limits.minimumDate }),
	).toThrow("is after");
});
