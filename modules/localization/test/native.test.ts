import { expect, mock, test } from "bun:test";

const calls: string[] = [];
let change: (() => void) | undefined;
let language = "en-US";
let canListen = true;
mock.module("sveltynx/module", () => ({
	nativeModule: () => ({
		call: (method: string) => {
			calls.push(method);
			return [{ languageTag: language }];
		},
		on: (_: string, listener: () => void) => {
			if (!canListen) throw new Error("There is no page");
			change = listener;
			return { remove() {} };
		},
	}),
}));
const load = async (copy: string) =>
	(await import(`../src/index.ts?${copy}`)) as typeof import("../src/index.js");

test("asks the phone once, until something changes", async () => {
	const { getCalendars, getLocales } = await load("page");
	expect(getLocales()[0].languageTag).toBe("en-US");
	getLocales();
	getCalendars();
	expect(calls).toEqual(["locales", "calendars"]);
	language = "de-AT";
	change?.();
	expect(getLocales()[0].languageTag).toBe("de-AT");
	expect(calls).toHaveLength(3);
});

test("asks each time where the phone cannot tell of a change", async () => {
	canListen = false;
	calls.length = 0;
	const { getLocales } = await load("task");
	getLocales();
	language = "en-US";
	expect(getLocales()[0].languageTag).toBe("en-US");
	expect(calls).toHaveLength(2);
});
