import { expect, mock, test } from "bun:test";

/** A stand-in for `DialogsModule`. */
const calls: unknown[][] = [];
let next: unknown = null;
let platform = "ios";
let frame: { left: number; top: number; width: number; height: number } | null = null;
mock.module("sveltynx/device", () => ({
	device: {
		get platform() {
			return platform;
		},
	},
}));
mock.module("sveltynx/renderer", () => ({ desktopElementFrame: async () => frame }));
mock.module("sveltynx/module", () => ({
	NativeError: class extends Error {
		constructor(
			readonly code: string,
			message: string,
		) {
			super(message);
		}
	},
	elementId: () => 7,
	nativeModule: () => ({
		callAsync: async (...call: unknown[]) => {
			calls.push(JSON.parse(JSON.stringify(call)));
			return next;
		},
		call: (...call: unknown[]) => calls.push(call),
	}),
}));
const dialogs = await import("../src/index.js");
const ask = async <Answer>(answer: unknown, body: () => Promise<Answer>) => {
	next = answer;
	return [await body(), calls.pop()];
};

test("an alert gives the index, and null for cancel", async () => {
	const buttons = [{ text: "No", style: "cancel" as const, id: 1 }, { text: "Yes" }];
	const call = ["alert", "Sure?", null, [{ text: "No", style: "cancel" }, { text: "Yes" }]];
	expect(await ask(1, () => dialogs.alert("Sure?", undefined, buttons))).toEqual([1, call]);
	expect(await ask(0, () => dialogs.alert("Sure?", undefined, buttons))).toEqual([null, call]);
	expect((await ask(null, () => dialogs.alert("Sure?", undefined, buttons)))[0]).toBeNull();
	expect(dialogs.alert("A", "b", [{}, {}, {}, {}])).rejects.toThrow("one to three");
});

test("confirm is true only for its own button", async () => {
	const body = () => dialogs.confirm("Delete?", "All of it", { ok: "Delete", destructive: true });
	const [answer, call] = await ask(1, body);
	expect(answer).toBe(true);
	expect(call).toEqual([
		"alert",
		"Delete?",
		"All of it",
		[{ style: "cancel" }, { text: "Delete", style: "destructive" }],
	]);
	expect((await ask(0, body))[0]).toBe(false);
	expect((await ask(null, body))[0]).toBe(false);
});

test("a menu sends the element, and icons as one path", async () => {
	const items = [
		{ text: "A", icon: ["M1 1h2", "m3 3v1"], onselect() {} },
		{ text: "B", checked: false },
	];
	expect(await ask(1, () => dialogs.showMenu({} as Event, items))).toEqual([
		1,
		[
			"menu",
			7,
			[
				{ text: "A", icon: "M0 0M1 1h2M0 0m3 3v1" },
				{ text: "B", checked: false },
			],
		],
	]);
});

test("a desktop menu sends a visible frame and rejects an absent anchor", async () => {
	platform = "desktop";
	frame = { left: 20, top: 10, width: 30, height: 12 };
	const items = [{ text: "Open" }];
	try {
		expect(await ask(0, () => dialogs.showMenu({} as Event, items))).toEqual([
			0,
			["menu", frame, items],
		]);
		frame = null;
		await expect(dialogs.showMenu({} as Event, items)).rejects.toMatchObject({
			code: "ERR_ELEMENT_GONE",
		});
	} finally {
		platform = "ios";
	}
});

test("a picker sends and gets what a clock shows", async () => {
	const value = new Date(2026, 11, 31, 23, 59, 30);
	const [day, call] = await ask("2027-01-01", () => dialogs.pickDate({ value }));
	expect(call).toEqual([
		"pick",
		{ mode: "date", value: "2026-12-31", minimum: null, maximum: null },
	]);
	expect(day).toEqual(new Date(2027, 0, 1));
	expect((await ask(null, () => dialogs.pickTime()))[0]).toBeNull();
});
