import { expect, mock, test } from "bun:test";

/** A stand-in for `QuickActionsModule`. */
const calls: unknown[][] = [];
const listeners: ((data: unknown) => void)[] = [];
mock.module("sveltynx/module", () => ({
	NativeError: class extends Error {
		constructor(
			readonly code: string,
			message: string,
		) {
			super(message);
		}
	},
	nativeModule: () => ({
		isAvailable: true,
		call: (name: string) =>
			name === "initial" ? { id: "new", title: "New", params: { href: "/new" } } : 4,
		callAsync: async (...call: unknown[]) => {
			calls.push(call);
			return true;
		},
		on: (_event: string, listener: (data: unknown) => void) => {
			listeners.push(listener);
			return { remove: () => listeners.splice(listeners.indexOf(listener), 1) };
		},
	}),
}));
const QuickActions = await import("../src/index.js");

test("knows the action that started the app", () => {
	expect(QuickActions.initial?.id).toBe("new");
	expect(QuickActions.maxCount).toBe(4);
	expect(new QuickActions.QuickAction().current?.params?.href).toBe("/new");
});

test("sends only what the phone can hold", async () => {
	await QuickActions.setItems([
		{ id: "a", title: "A", params: { href: "/a", gone: undefined, none: null, n: 2 } },
		{ id: "b", title: "B", icon: "symbol:star" },
	]);
	expect(calls.pop()).toEqual([
		"setItems",
		[
			{ id: "a", title: "A", subtitle: null, icon: null, params: { href: "/a", n: 2 } },
			{ id: "b", title: "B", subtitle: null, icon: "symbol:star", params: null },
		],
	]);
	await QuickActions.setItems();
	expect(calls.pop()).toEqual(["setItems", []]);
	expect(QuickActions.setItems([{ id: "x" } as never])).rejects.toThrow("an id and a title");
});

test("the last action is the one chosen after", () => {
	const seen: string[] = [];
	const subscription = QuickActions.addListener((action) => seen.push(action.id));
	for (const listener of [...listeners]) listener({ id: "search", title: "Search" });
	subscription.remove();
	expect(seen).toEqual(["search"]);
	expect(new QuickActions.QuickAction().current?.id).toBe("search");
});
