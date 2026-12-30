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

/** How the phone started the app. */
let started: { link?: string; history?: string } = {};
// The router asks the phone for a few things, and there is none here.
mock.module("sveltynx/device", () => ({ openUrl: async () => {} }));
mock.module("sveltynx/globals/fetch", () => ({ setFetchBase() {}, NetworkError: Error }));
mock.module("sveltynx/internal/bridge", () => ({ call: async () => {} }));
mock.module("sveltynx/internal/shell", () => ({
	onShellProps() {},
	reportError() {},
	startProps: () => started,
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

test("the next navigation takes what was preloaded, once", async () => {
	const { router, loads, dataOf } = app();
	await router.goto("/");
	await Promise.all([router.preload("/other"), router.preload("/other")]);
	expect(loads).toEqual({ list: 1, other: 1 });
	await router.goto("/other#here");
	expect(dataOf(1)).toEqual({ count: 1 });
	expect(router.top?.url.hash).toBe("#here");
	router.back();
	await router.goto("/other");
	expect(dataOf(1)).toEqual({ count: 2 });
});

test("a tap does not wait for a second answer while the first is on its way", async () => {
	const { router, loads } = app();
	await router.goto("/");
	void router.preload("/other");
	await router.goto("/other");
	expect(loads.other).toBe(1);
});

test("what was preloaded is gone after another navigation, and after an invalidation", async () => {
	const { router, loads } = app();
	await router.goto("/");
	await router.preload("/other");
	await router.goto("/add");
	await router.goto("/other");
	expect(loads.other).toBe(2);

	router.back();
	await router.preload("/other");
	await router.refresh(isItems, false);
	await router.goto("/other");
	expect(loads.other).toBe(4);

	router.back();
	await router.preload("/other");
	await router.goto("/other", { invalidateAll: true });
	expect(loads.other).toBe(6);
});

test("a preloaded error is not kept", async () => {
	const { router } = app();
	await router.goto("/");
	const result = await router.preload("/nowhere");
	expect("page" in result && result.page.status).toBe(404);
	expect(await router.preload("/nowhere")).not.toBe(result);
});

/** An app with three tabs, where `/scan` has pages under it. */
function tabbed() {
	const page = { component: async () => ({}) };
	const route = (id: string) => ({ id, layouts: [0], errors: [], leaf: 1 });
	const manifest = {
		nodes: [page, page],
		routes: ["/", "/scan", "/scan/[id]", "/settings"].map(route),
		hooks: {},
	};
	const router = new Router(manifest as never);
	const open = () => router.addTabs(["/", "/scan", "/settings"]);
	const stack = (tab: string) => router.stack(tab).map(({ href }) => href);
	return { router, open, stack };
}
/** The first page of a tab that opens behind another one comes a little later. */
const loaded = () => new Promise((resolve) => setTimeout(resolve, 5));

test("goto opens a tab, also with a search in the address", async () => {
	const { router, open, stack } = tabbed();
	await router.goto("/");
	open();
	await router.goto("/scan?find=ABC");
	await loaded();
	expect(router.active.peek()).toBe("/scan");
	expect(stack("/scan")).toEqual(["/scan?find=ABC"]);
	expect(router.top?.page.url.searchParams.get("find")).toBe("ABC");
	expect(stack("/")).toEqual(["/"]);
	const [screen] = router.stack("/scan");

	// The tab has a page over its first one, which goes, and the first one stays the same screen.
	await router.goto("/scan/1");
	await router.goto("/settings");
	await router.goto("/scan?find=DEF");
	expect(router.active.peek()).toBe("/scan");
	expect(stack("/scan")).toEqual(["/scan?find=DEF"]);
	expect(router.top).toBe(screen as never);

	// From the tab itself too, and back to no search.
	await router.goto("/scan?find=GHI");
	expect(stack("/scan")).toEqual(["/scan?find=GHI"]);
	await router.goto("/scan");
	expect(stack("/scan")).toEqual(["/scan"]);
	expect(router.top).toBe(screen as never);
});

test("a page under a tab's opens over the tab that is open", async () => {
	const { router, open, stack } = tabbed();
	await router.goto("/settings");
	open();
	await router.goto("/scan/1?find=ABC");
	await router.goto("/scan/1?find=DEF");
	await loaded();
	expect(router.active.peek()).toBe("/settings");
	expect(stack("/settings")).toEqual(["/settings", "/scan/1?find=ABC", "/scan/1?find=DEF"]);
	router.back();
	expect(router.top?.href).toBe("/scan/1?find=ABC");
});

test("a link from outside and what was open before keep the search of a tab", async () => {
	for (const [props, expected] of [
		[{ link: "my-app://scan?find=ABC" }, ["/scan?find=ABC"]],
		[{ link: "my-app://scan/1?find=ABC" }, ["/scan", "/scan/1?find=ABC"]],
		[{ history: '["/scan?find=ABC","/scan/1"]' }, ["/scan?find=ABC", "/scan/1"]],
		[{ history: '["/scan","/scan?find=ABC"]' }, ["/scan?find=ABC"]],
	] as const) {
		started = props;
		const { router, open, stack } = tabbed();
		// `<Tabs>` is there once the first page is.
		router.after.add(() => void open());
		await router.start();
		await loaded();
		started = {};
		expect(router.active.peek()).toBe("/scan");
		expect(stack("/scan")).toEqual([...expected]);
	}
});
