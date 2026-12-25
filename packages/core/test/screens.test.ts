import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { type Component, mount } from "svelte";
import { compile, compileModule } from "svelte/compiler";
import { type FakeElement, find, print } from "./engine.js";

/** The phone's half of what is `position: fixed`: what Lynx put over the app, and what is on a screen. */
const phone = {
	over: [] as number[],
	pinned: [] as number[][],
	loose: () => phone.over.splice(0),
	pin: (args: number[]) => phone.pinned.push(args) > 0,
};
/** The router's own screens, with pages that have an `await` in them. */
Object.assign(globalThis, {
	lynx: {
		getJSContext: () => ({ addEventListener() {}, dispatchEvent() {} }),
		module: () => ({
			invoke: (method: string, name: string, call: string, args: number[]) =>
				method === "has" ? name === "Screens" : { value: phone[call as "loose" | "pin"](args) },
		}),
	},
});
const native = path.resolve(import.meta.dir, "../../kit/src/native");
const renderer = Bun.resolveSync("sveltynx/renderer", native);
Bun.plugin({
	name: "svelte",
	setup(build) {
		const js = (contents: string) => ({ contents, loader: "js" as const });
		const experimental = { async: true, customRenderer: renderer };
		build.onLoad({ filter: /\.svelte$/ }, async ({ path: filename }) =>
			js(compile(await Bun.file(filename).text(), { filename, experimental }).js.code),
		);
		build.onLoad({ filter: /\.svelte\.js$/ }, async ({ path: filename }) =>
			js(compileModule(await Bun.file(filename).text(), { filename }).js.code),
		);
	},
});
const { setPage, default: draw } = await import(renderer);
const { createRouter } = await import(`${native}/router.ts`);
const { default: App } = (await import(`${native}/App.svelte`)) as { default: Component };

const folder = mkdtempSync(path.join(import.meta.dir, ".tmp-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));
const rest = () => new Promise((resolve) => setTimeout(resolve, 5));

let files = 0;
async function start(pages: Record<string, string>) {
	const components: Component[] = [];
	for (const source of Object.values(pages)) {
		const file = path.join(folder, `Page${++files}.svelte`);
		await Bun.write(file, source.replaceAll("$app/state", `${native}/state.ts`));
		components.push(((await import(file)) as { default: Component }).default);
	}
	const [layout, ...leaves] = components;
	const router = createRouter({
		nodes: [
			{ component: layout, server: false },
			...leaves.map((component) => ({ component, server: false })),
		],
		routes: Object.keys(pages)
			.slice(1)
			.map((id, index) => ({ id, layouts: [0], errors: [undefined], leaf: index + 1 })),
		errors: [],
		params: {},
		hooks: {},
		server: "http://localhost",
	});
	const page = __CreatePage("0", 0) as unknown as FakeElement;
	mount(App, {
		target: setPage(page as never),
		renderer: draw,
		props: { router } as never,
		transformError: (error) => router.toAppError(error),
	});
	await router.goto("/", {}, "enter");
	await rest();
	return { router, page };
}

/** What the text with the id `path` says, and each screen. */
const texts = (page: FakeElement) => {
	const [head, stack] = page.children as [FakeElement, FakeElement];
	return [print(head), ...stack.children.map((screen) => screen.children.map(print).join(""))];
};
const tap = (page: FakeElement, id: string) =>
	find(page, id).events["bindEvent:tap"]?.value({ preventDefault() {} });

/** Values that the pages wait for, and that a test hands over. */
const waiting = new Map<string, PromiseWithResolvers<string>>();
const answer = (name: string) => {
	const found = waiting.get(name) ?? Promise.withResolvers<string>();
	waiting.set(name, found);
	return found;
};
Object.assign(globalThis, { ask: (name: string) => answer(name).promise });

const layout = `<script>import { page, navigating } from '$app/state'; let { children } = $props()</script>
	<text>{page.url.pathname}{navigating.to ? ' busy' : ''}</text>{@render children()}`;
const home = `<script>let n = $state(0)</script><view id="add" ontap={() => n++}><text>home {n}</text></view>`;

test("a screen with an await opens when it is ready, and the one before it works until then", async () => {
	const { router, page } = await start({
		layout,
		"/": home,
		"/slow": `<text>slow {await ask('slow')}</text>`,
	});
	const seen: string[] = [];
	router.after.add(({ to }: { to: { url: URL } }) => seen.push(to.url.pathname));
	const going = router.goto("/slow");
	await rest();
	expect(texts(page)).toEqual(["<text>/ busy</text>", "<view><text>home 0</text></view>"]);
	tap(page, "add");
	await rest();
	expect(texts(page)).toEqual(["<text>/ busy</text>", "<view><text>home 1</text></view>"]);
	expect(seen).toEqual([]);
	answer("slow").resolve("now");
	await going;
	expect(seen).toEqual(["/slow"]);
	expect(texts(page)).toEqual([
		"<text>/slow</text>",
		"<view><text>home 1</text></view>",
		"<text>slow now</text>",
	]);
	router.back();
	await rest();
	expect(texts(page)).toEqual(["<text>/</text>", "<view><text>home 1</text></view>"]);
});

test("a screen with a boundary opens at once", async () => {
	const { router, page } = await start({
		layout,
		"/": home,
		"/slow": `<svelte:boundary><text>{await ask('later')}</text>{#snippet pending()}<text>wait</text>{/snippet}</svelte:boundary>`,
	});
	await router.goto("/slow");
	expect(texts(page).at(-1)).toBe("<text>wait</text>");
	// The answer comes while the screen is under another one.
	await router.goto("/");
	expect(texts(page).length).toBe(2);
	answer("later").resolve("there");
	await router.goto("/slow");
	await rest();
	expect(texts(page).at(-1)).toBe("<text>there</text>");
});

test("a tab with an await opens when it is ready, and the others stay as they were", async () => {
	const { router, page } = await start({
		layout: `<script>import TabHost from '${native}/TabHost.svelte'; let { children } = $props();</script>
			<TabHost items={[{ href: '/' }, { href: '/two' }]} {children}>{#snippet bar({ active })}<text id="bar">{active}</text>{/snippet}</TabHost>`,
		"/": home,
		"/two": `<text>two {await ask('two')}</text>`,
	});
	const bar = () => find(page, "bar").children.map(print).join("");
	tap(page, "add");
	const opening = router.openTab("/two");
	await rest();
	expect(bar()).toBe("/");
	expect(print(page)).toContain("home 1");
	answer("two").resolve("here");
	await opening;
	expect(bar()).toBe("/two");
	expect(print(page)).toContain("two here");
	await router.openTab("/");
	await rest();
	expect(bar()).toBe("/");
	expect(print(page)).toContain("home 1");
});

test("a page that throws or awaits a rejection shows the error page, inside its layouts", async () => {
	const error = console.error;
	console.error = () => {};
	try {
		const { router, page } = await start({
			layout,
			"/": home,
			"/rejects": `<text>{await Promise.reject(new Error('no'))}</text>`,
			"/throws": `<script>throw new Error('no')</script>`,
		});
		for (const path of ["/rejects", "/throws"]) {
			await router.goto(path);
			await rest();
			expect(router.top.page.status).toBe(500);
			expect(texts(page)[0]).toBe(`<text>${path}</text>`);
			expect(texts(page).at(-1)).toContain("<text>500</text><text>Internal Error</text>");
			expect(texts(page)[1]).toBe("<view><text>home 0</text></view>");
		}
	} finally {
		console.error = error;
	}
});

test("what is fixed on a page belongs to its screen, and in the layout to none", async () => {
	const { router, page } = await start({
		layout: `<script>let { children } = $props();</script><view id="bar"></view>{@render children()}`,
		"/": `<view id="plus"></view>`,
		"/two": `<text>two</text>`,
	});
	phone.pinned.length = 0;
	phone.over = [find(page, "plus").id, find(page, "bar").id];
	await router.goto("/two");
	await rest();
	const [screen] = (page.children[1] as FakeElement).children;
	expect(phone.pinned).toEqual([[find(page, "plus").id, (screen as FakeElement).id]]);
});
