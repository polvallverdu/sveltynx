import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fromUtcDay, shownDate, shownTime, toUtcDay } from "../src/date-time.js";

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");
const names = (text: string, pattern: RegExp) =>
	[...text.matchAll(pattern)].map((match) => match[1]).sort();

test("every native view has a stand-in on the website and a type", () => {
	for (const set of ["jetpack-compose", "swift-ui", "ui-set", "components"]) {
		const native = names(read(`native/${set}.js`), /export \{ default as (\w+) \}/g);
		const web = names(read(`web/${set}.js`), /export (?:const|\{ default as) (\w+)/g);
		const typed = names(read(`${set}.ts`), /export declare const (\w+)/g);
		expect(native.filter((name) => !web.includes(name))).toEqual([]);
		expect(native.filter((name) => !typed.includes(name))).toEqual([]);
	}
});

test("a moment is shown as the day and the time where the reader is", () => {
	const moment = new Date(2026, 2, 9, 7, 5).getTime();
	expect(shownDate(moment)).toBe("2026-03-09");
	expect(shownTime(moment)).toBe("07:05");
});

test("Material's days are midnights in UTC, and keep the time of day on the way back", () => {
	const moment = new Date(2026, 2, 9, 23, 30).getTime();
	expect(toUtcDay(moment)).toBe(Date.UTC(2026, 2, 9));
	const next = new Date(fromUtcDay(Date.UTC(2026, 11, 25), moment));
	expect([
		next.getFullYear(),
		next.getMonth(),
		next.getDate(),
		next.getHours(),
		next.getMinutes(),
	]).toEqual([2026, 11, 25, 23, 30]);
});
