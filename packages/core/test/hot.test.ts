import { expect, test } from "bun:test";

const { isReplaceable, collect } = await import("../src/hot.js");

test("replaces components and their styles, and nothing else", () => {
	expect(isReplaceable("(sveltynx:main-thread)/./src/routes/+page.svelte")).toBe(true);
	expect(
		isReplaceable(
			"./src/lib/Row.svelte.css!=!./node_modules/x/loader.js!./src/lib/Row.svelte?sveltynx-css",
		),
	).toBe(true);
	expect(isReplaceable("(sveltynx:main-thread)/./src/app.css")).toBe(true);
	expect(isReplaceable("(sveltynx:main-thread)/./src/lib/posts.remote.ts")).toBe(true);
	expect(isReplaceable("./src/lib/api.ts")).toBe(false);
	expect(isReplaceable("./src/lib/count.svelte.ts")).toBe(false);
	expect(isReplaceable("./.sveltynx/entry.js")).toBe(false);
});

const names = {
	manifest: (hash: string) => `main.${hash}.hot-update.json`,
	chunk: (id: string, hash: string) => `${id}.${hash}.hot-update.js`,
};

/** The files of a dev server that built `a`, then `b` and `c`. */
const chunk = (next: string, modules: Record<string, string>) =>
	`exports.modules = {${Object.entries(modules)
		.map(([id, body]) => `${JSON.stringify(id)}: function () { ${body} }`)
		.join(",")}};
exports.runtime = function(__webpack_require__) {
__webpack_require__.h = () => ("${next}")
};`;
const files: Record<string, string> = {
	"main.a.hot-update.json": JSON.stringify({ c: ["main"], r: [], m: [] }),
	"main.a.hot-update.js": chunk("b", {
		"./Row.svelte": 'throw new Error("Module build failed")',
		"./app.css": "",
	}),
	"main.b.hot-update.json": JSON.stringify({ c: ["main"], r: [], m: [] }),
	"main.b.hot-update.js": chunk("c", { "./Row.svelte": "return 2" }),
};
const read = async (file: string) => files[file];

test("puts the builds since the running one together, so a failed one does no harm", async () => {
	const steps = await collect("a", "c", names, read);
	expect(steps?.changed.sort()).toEqual(["./Row.svelte", "./app.css"]);
	expect(steps?.manifest).toEqual({ c: ["main"], r: [], m: [] });
	const main = steps?.chunks.get("main");
	if (!main?.runtime) throw new Error("No update for main");
	expect((main.modules["./Row.svelte"] as () => number)()).toBe(2);
	const require = {} as { h(): string };
	main.runtime(require);
	expect(require.h()).toBe("c");
});

test("gives up when a build on the way is not there", async () => {
	expect(await collect("x", "c", names, read)).toBeUndefined();
	expect(await collect("a", "z", names, read)).toBeUndefined();
});
