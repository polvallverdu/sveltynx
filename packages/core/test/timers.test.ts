import { expect, test } from "bun:test";
import { calmTimers } from "../src/globals/timers.js";

test("clearing no timer does nothing", () => {
	const cleared: unknown[] = [];
	const clear = (id: unknown) => {
		if (typeof id !== "number") throw new Error("param 0 should be Number");
		cleared.push(id);
	};
	const scope = { clearTimeout: clear as (id?: unknown) => void, clearInterval: clear };
	calmTimers(scope);
	scope.clearTimeout();
	scope.clearInterval(undefined);
	scope.clearInterval(null);
	scope.clearInterval(7);
	expect(cleared).toEqual([7]);
});

/** The engine's own timers: Lynx's `Int64()` is 0 for a number with a fraction. */
function engine() {
	const started: { name: string; run: (event: object) => void; delay: number }[] = [];
	const start = (name: string) => (run: unknown, delay: unknown) => {
		if (typeof run !== "function") throw new Error("param 0 should be Callable");
		if (typeof delay !== "number") throw new Error("param 1 should be Number");
		return started.push({
			name,
			run: run as (event: object) => void,
			delay: Number.isInteger(delay) ? delay : 0,
		});
	};
	const scope = { setTimeout: start("setTimeout"), setInterval: start("setInterval") } as Record<
		"setTimeout" | "setInterval",
		(run: unknown, delay?: unknown, ...args: unknown[]) => unknown
	>;
	calmTimers(scope);
	return { scope, started };
}

test("a timer takes any delay that a browser takes", () => {
	const { scope, started } = engine();
	const delays: [given: unknown, waits: number][] = [
		[2000, 2000],
		[2000.5, 2000],
		[1234.567, 1234],
		[0.9, 0],
		["250.5", 250],
		[-5, 0],
		[-0.5, 0],
		[undefined, 0],
		[null, 0],
		[Number.NaN, 0],
		[Number.POSITIVE_INFINITY, 0],
		["soon", 0],
	];
	for (const name of ["setTimeout", "setInterval"] as const) {
		started.length = 0;
		for (const [given] of delays) scope[name](() => {}, given);
		scope[name](() => {});
		expect(started.map(({ delay }) => delay)).toEqual([...delays.map(([, waits]) => waits), 0]);
		expect(started.every((timer) => timer.name === name && !Object.is(timer.delay, -0))).toBe(true);
	}
});

test("a timer gives its number, and its function what came after the delay", () => {
	const { scope, started } = engine();
	const heard: unknown[][] = [];
	const run = (...args: unknown[]) => heard.push(args);
	expect(scope.setTimeout(run, 1.5, "a", 2)).toBe(1);
	expect(scope.setInterval(run, 1.5)).toBe(2);
	for (const timer of started) timer.run({});
	expect(heard).toEqual([["a", 2], []]);
	expect(() => scope.setTimeout("alert()", 1)).toThrow("Callable");
});
