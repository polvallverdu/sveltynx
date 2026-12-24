import { expect, mock, test } from "bun:test";
import { compileModule } from "svelte/compiler";

Bun.plugin({
	name: "runes",
	setup(build) {
		build.onLoad({ filter: /\.svelte\.js$/ }, async ({ path }) => ({
			contents: compileModule(await Bun.file(path).text(), { filename: path }).js.code,
			loader: "js",
		}));
	},
});

// The router asks the phone for a few things, and there is none here.
mock.module("sveltynx/device", () => ({ openUrl: async () => {} }));
mock.module("sveltynx/globals/fetch", () => ({ setFetchBase() {}, NetworkError: Error }));
mock.module("sveltynx/internal/bridge", () => ({ call: async () => {} }));
mock.module("sveltynx/internal/shell", () => ({
	onShellProps() {},
	reportError() {},
	startProps: () => ({}),
}));
mock.module("sveltynx/renderer", () => ({ setImageBase() {} }));
const { Router } = await import("../src/native/router.js");

/** An app with a list, a screen that adds to it and one that has nothing to do with it. */
function app() {
	const items = ["one"];
	const loads = { list: 0, other: 0 };
	const page = (load?: unknown) => ({ component: async () => ({}), universal: load && { load } });
	const manifest = {
		nodes: [
			page(),
			page(({ depends }: { depends: (key: string) => void }) => {
				depends("app:items");
				loads.list++;
				return { items: [...items] };
			}),
			page(() => ({ count: ++loads.other })),
			page(),
		],
		routes: [
			{ id: "/", layouts: [0], errors: [], leaf: 1 },
			{ id: "/other", layouts: [0], errors: [], leaf: 2 },
			{ id: "/add", layouts: [0], errors: [], leaf: 3 },
		],
		hooks: {},
	};
	const router = new Router(manifest as never);
	const dataOf = (index: number) => router.stack("")[index]?.content.peek().branch.at(-1)?.data;
	return { router, items, loads, dataOf };
}

const isItems = (url: URL) => url.href === "app:items";

test("invalidate loads the screens under the current one that use what changed", async () => {
	const { router, items, loads, dataOf } = app();
	await router.goto("/");
	await router.goto("/other");
	await router.goto("/add");
	items.push("two");
	await router.refresh(isItems, false);
	expect(dataOf(0)).toEqual({ items: ["one", "two"] });
	expect(loads).toEqual({ list: 2, other: 1 });
});

test("goto does so for what it invalidates", async () => {
	const { router, items, loads, dataOf } = app();
	await router.goto("/");
	await router.goto("/add");
	items.push("two");
	await router.goto("/other", { replace: true, invalidate: [isItems] });
	expect(dataOf(0)).toEqual({ items: ["one", "two"] });
	expect(loads).toEqual({ list: 2, other: 1 });
});
