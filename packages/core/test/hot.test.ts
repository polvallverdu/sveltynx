import { expect, test } from "bun:test";

const scope = globalThis as Record<string, unknown>;
let hash = "a";
scope.__webpack_require__ = { h: () => hash, p: "http://localhost:8091/" };
const { isReplaceable, update } = await import("../src/hot.js");

/** Rspack's hot API, with one build after another. */
function builds(steps: (string | number)[][]) {
	const applied: (string | number)[][] = [];
	let status = "idle";
	const hot = {
		status: () => status,
		check: async () => steps[applied.length] ?? null,
		apply: async () => {
			const step = steps[applied.length] ?? [];
			applied.push(step);
			hash = String.fromCharCode(hash.charCodeAt(0) + 1);
			status = "idle";
			return step;
		},
	};
	return { hot, applied };
}

test("replaces components and their styles, and nothing else", () => {
	expect(isReplaceable("./src/routes/+page.svelte")).toBe(true);
	expect(
		isReplaceable(
			"./src/lib/Row.svelte.css!=!./node_modules/x/loader.js!./src/lib/Row.svelte?sveltynx-css",
		),
	).toBe(true);
	expect(isReplaceable("./src/app.css")).toBe(true);
	expect(isReplaceable("./src/lib/api.ts")).toBe(false);
	expect(isReplaceable("./src/lib/count.svelte.ts")).toBe(false);
	expect(isReplaceable("./.sveltynx/entry.js")).toBe(false);
});

test("steps through each build to the newest", async () => {
	hash = "a";
	const { hot, applied } = builds([["./src/A.svelte"], ["./src/B.svelte"]]);
	expect(await update(hot, "c")).toBe(true);
	expect(applied).toEqual([["./src/A.svelte"], ["./src/B.svelte"]]);
});

test("says so when it has the newest already", async () => {
	hash = "c";
	const { hot, applied } = builds([]);
	expect(await update(hot, "c")).toBe(true);
	expect(applied).toEqual([]);
});

test("refuses a change to a module that may have done things", async () => {
	hash = "a";
	const { hot, applied } = builds([["./src/A.svelte", "./src/lib/api.ts"]]);
	expect(await update(hot, "b")).toBe(false);
	expect(applied).toEqual([]);
});

test("refuses a build it cannot get to", async () => {
	hash = "a";
	const { hot } = builds([]);
	expect(await update(hot, "z")).toBe(false);
});
