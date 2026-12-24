import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { type Component, flushSync, mount, tick } from "svelte";
import { compile, compileModule } from "svelte/compiler";
import { type FakeElement, find, print } from "./engine.js";

/** The app's `await` in components: `compilerOptions.experimental.async` of `sveltekit()`. */
const core = path.resolve(import.meta.dir, "..");
const native = path.resolve(import.meta.dir, "../../kit/src/native");
const { setPage, default: renderer } = await import(`${core}/src/renderer.ts`);

Bun.plugin({
	name: "runes",
	setup(build) {
		build.onLoad({ filter: /while-shown\.svelte\.js$/ }, async ({ path: file }) => ({
			contents: compileModule(await Bun.file(file).text(), { filename: file }).js.code,
			loader: "js",
		}));
	},
});

interface FakeList extends FakeElement {
	draw(list: FakeElement, id: number, index: number, operation: number): number;
	free(list: FakeElement, id: number, sign: number): void;
}
let lists: FakeList[] = [];
Object.assign(globalThis, {
	__CreateList(_: number, draw: FakeList["draw"], free: FakeList["free"]) {
		const list = Object.assign(__CreateElement("list", 0) as unknown as FakeList, { draw, free });
		lists.push(list);
		return list;
	},
});

let folder = "";
let page: FakeElement;
beforeEach(async () => {
	folder = await mkdtemp(path.join(import.meta.dir, ".tmp-"));
	page = __CreatePage("0", 0) as unknown as FakeElement;
});
afterEach(async () => {
	lists = [];
	await rm(folder, { recursive: true });
});

const experimental = { async: true, customRenderer: `${core}/src/renderer.ts` };
async function component(name: string, code: string) {
	const { js } = compile(code, { filename: `${name}.svelte`, experimental });
	await Bun.write(
		path.join(folder, `${name}.js`),
		js.code.replaceAll("List.svelte", "List.js").replaceAll("./changes.js", `${native}/changes.ts`),
	);
}

async function render(source: string, props: Record<string, unknown> = {}) {
	await component("Test", source);
	const { default: Test } = (await import(`${folder}/Test.js`)) as { default: Component };
	mount(Test, { target: setPage(page as never), renderer, props });
	flushSync();
}
const tap = (id: string) => find(page, id).events["bindEvent:tap"]?.value({});

/** Svelte puts in what arrived a few turns later. */
const rest = () => new Promise((resolve) => setTimeout(resolve));

/** A value that the test hands over when it wants. */
function later<T>() {
	const { promise, resolve, reject } = Promise.withResolvers<T>();
	return { promise, resolve, reject };
}

test("shows pending, then what was awaited", async () => {
	const name = later<string>();
	await render(
		`<script>let { name } = $props()</script>
		<svelte:boundary><text>{await name}</text>{#snippet pending()}<text>wait</text>{/snippet}</svelte:boundary>`,
		{ name: name.promise },
	);
	expect(print(page)).toBe("<page><text>wait</text></page>");
	name.resolve("Ada");
	await rest();
	expect(print(page)).toBe("<page><text>Ada</text></page>");
});

test("shows failed for a rejection, and tries again", async () => {
	let tries = 0;
	await render(
		`<script>let { load } = $props()</script>
		<svelte:boundary><text>{await load()}</text>
		{#snippet pending()}<text>wait</text>{/snippet}
		{#snippet failed(error, reset)}<view id="again" ontap={reset}><text>{error.message}</text></view>{/snippet}</svelte:boundary>`,
		{
			load: async () => {
				if (!tries++) throw new Error("no luck");
				return "luck";
			},
		},
	);
	await rest();
	expect(print(page)).toBe("<page><view><text>no luck</text></view></page>");
	tap("again");
	await rest();
	expect(print(page)).toBe("<page><text>luck</text></page>");
});

test("keeps the old value until the new one is there, and says that it waits", async () => {
	const answers = [later<string>(), later<string>()];
	await render(
		`<script>let { get } = $props(); let n = $state(0);</script>
		<svelte:boundary><view id="next" ontap={() => n++}><text>{n}: {await get(n)}</text><text>{$effect.pending() ? 'busy' : 'idle'}</text></view>
		{#snippet pending()}<text>wait</text>{/snippet}</svelte:boundary>`,
		{ get: (n: number) => answers[n]?.promise },
	);
	answers[0]?.resolve("one");
	await rest();
	expect(print(page)).toContain("<text>0: one</text><text>idle</text>");
	tap("next");
	await tick();
	expect(print(page)).toContain("<text>0: one</text><text>busy</text>");
	answers[1]?.resolve("two");
	await rest();
	expect(print(page)).toContain("<text>1: two</text><text>idle</text>");
});

test("awaits at the top of a component", async () => {
	const name = later<string>();
	await component(
		"Inner",
		`<script>let { name } = $props(); const shown = await name;</script><text>{shown}</text>`,
	);
	await render(
		`<script>import Inner from './Inner.js'; let { name } = $props()</script>
		<svelte:boundary><Inner {name} />{#snippet pending()}<text>wait</text>{/snippet}</svelte:boundary>`,
		{ name: name.promise },
	);
	expect(print(page)).toBe("<page><text>wait</text></page>");
	name.resolve("Ada");
	await rest();
	expect(print(page)).toBe("<page><text>Ada</text></page>");
});

async function list() {
	const row = await Bun.file(`${native}/row.svelte.js`).text();
	await Bun.write(
		`${folder}/row.svelte.js`,
		compileModule(row, { filename: "row.svelte.js", experimental: { async: true } }).js.code,
	);
	await component("List", await Bun.file(`${native}/List.svelte`).text());
}
const shown = () => (lists[0] as FakeList).children.map(print);

const row = `<List {items}>{#snippet row(item)}<text>{item.id}</text><text>{await get(item.id)}</text>{/snippet}</List>`;
const list3 = { items: [{ id: "a" }, { id: "b" }, { id: "c" }] };

test("a row of a list waits by itself, as the engine wants its element at once", async () => {
	await list();
	const answers = { a: later<string>(), b: later<string>(), c: later<string>() };
	const get = (id: keyof typeof answers) => answers[id].promise;
	await render(
		`<script>import List from './List.svelte'; let { get, items } = $props()</script>${row}`,
		{ get, ...list3 },
	);
	const [engine] = lists as [FakeList];
	const first = engine.draw(engine, engine.id, 0, 0);
	expect(first).toBeGreaterThan(0);
	engine.draw(engine, engine.id, 1, 0);
	const waiting = `<list-item><view></view></list-item>`;
	expect(shown()).toEqual([waiting, waiting]);
	// Without a height the engine would ask for every row to fill the list.
	expect(engine.children[0]?.children[0]?.attributes.style).toBe("height: 64px");
	answers.a.resolve("A");
	await rest();
	expect(shown()).toEqual(["<list-item><text>a</text><text>A</text></list-item>", waiting]);

	// The first row's elements show the third item. They may not show the first one until it is there.
	engine.free(engine, engine.id, first);
	expect(engine.draw(engine, engine.id, 2, 0)).toBe(first);
	expect(engine.children[0]?.attributes["item-key"]).toBe("c");
	expect(shown()).toEqual([waiting, waiting]);
	answers.c.resolve("C");
	answers.b.resolve("B");
	await rest();
	expect(shown()).toEqual([
		"<list-item><text>c</text><text>C</text></list-item>",
		"<list-item><text>b</text><text>B</text></list-item>",
	]);
});

test("a row with a boundary of its own does not show the item it had before", async () => {
	await list();
	const answers = {
		a: later<string>(),
		b: later<string>(),
		c: later<string>(),
		d: later<string>(),
	};
	const get = (id: keyof typeof answers) => answers[id].promise;
	await render(
		`<script>import List from './List.svelte'; let { get, items } = $props()</script>
		<List {items}>{#snippet row(item)}<svelte:boundary><text>{item.id}: {await get(item.id)}</text>
			{#snippet pending()}<text>{item.id}</text>{/snippet}</svelte:boundary>{/snippet}</List>`,
		{ get, items: ["a", "b", "c", "d"].map((id) => ({ id })) },
	);
	const [engine] = lists as [FakeList];
	const row = (text: string) => `<list-item><text>${text}</text></list-item>`;
	const first = engine.draw(engine, engine.id, 0, 0);
	const second = engine.draw(engine, engine.id, 1, 0);
	expect(shown()).toEqual([row("a"), row("b")]);
	answers.a.resolve("A");
	answers.b.resolve("B");
	await rest();
	expect(shown()).toEqual([row("a: A"), row("b: B")]);
	const keyOf = (id: number) =>
		engine.children.find((child) => child.id === id)?.attributes["item-key"];
	// The first one that waits gives its place to another. Later ones are made again in their element.
	engine.free(engine, engine.id, first);
	expect(keyOf(engine.draw(engine, engine.id, 2, 0))).toBe("c");
	expect(shown().toSorted()).toEqual([row("b: B"), row("c")]);
	engine.free(engine, engine.id, second);
	expect(engine.draw(engine, engine.id, 3, 0)).toBe(second);
	expect(keyOf(second)).toBe("d");
	expect(shown().toSorted()).toEqual([row("c"), row("d")]);
	answers.d.resolve("D");
	answers.c.resolve("C");
	await rest();
	expect(shown().toSorted()).toEqual([row("c: C"), row("d: D")]);
});

test("a row that awaits nothing keeps its elements when it shows another item", async () => {
	await list();
	await render(
		`<script>import List from './List.svelte'; let { items } = $props()</script>
		<List {items}>{#snippet row(item)}<text>{item.id}</text>{/snippet}</List>`,
		list3,
	);
	const [engine] = lists as [FakeList];
	const first = engine.draw(engine, engine.id, 0, 0);
	const element = engine.children[0]?.children[0];
	engine.free(engine, engine.id, first);
	engine.draw(engine, engine.id, 2, 0);
	expect(engine.children[0]?.children[0]).toBe(element as FakeElement);
	expect(shown()).toEqual(["<list-item><text>c</text></list-item>"]);
});

test("only the queries that a screen shows are asked for again", async () => {
	const { query_map, refreshQueries, resetQueries } = await import(`${native}/remote-queries.ts`);
	const asked: string[] = [];
	const entries = new Map();
	query_map.set("shop", entries);
	for (const name of ["list", "price", "account"]) {
		const log = (what: string) => () => void asked.push(`${what} ${name}`);
		const does = { refresh: log("refresh"), reset: log("reset"), start: log("start") };
		entries.set(name, { resource: Object.assign(Promise.resolve(), does) });
	}
	const read = (name: string) => {
		query_map.get("shop").get(name);
		return name;
	};
	// A tap asked for this one. The phone's engine has not cleared it yet.
	read("account");
	await render(
		`<script>
			let { read } = $props();
			let open = $state(true);
			let price = $derived(read("price"));
		</script>
		<text id="list">{read("list")}</text>
		{#if open}<text>{price}</text>{/if}
		<view id="close" ontap={() => (open = false)}></view>`,
		{ read },
	);

	await refreshQueries()();
	expect(asked.splice(0)).toEqual(["refresh list", "refresh price", "reset account"]);

	tap("close");
	for (let turn = 0; turn < 3; turn++) await rest();
	// Whoever shows it next hears it fresh.
	expect(asked.splice(0)).toEqual(["reset price"]);
	await refreshQueries()();
	expect(asked.splice(0)).toEqual(["refresh list", "reset price", "reset account"]);

	const start = resetQueries();
	expect(asked.splice(0)).toEqual(["reset list", "reset price", "reset account"]);
	start();
	expect(asked).toEqual(["start list"]);
});

test("a query that a page awaits is read once for each answer", async () => {
	const { query_map } = await import(`${native}/remote-queries.ts`);
	const entries = new Map();
	query_map.set("shop", entries);
	let resets = 0;
	entries.set("item", { resource: { reset: () => resets++ } });
	let reads = 0;
	const ask = async (id: number) => {
		reads++;
		query_map.get("shop").get("item");
		await rest();
		return `item ${id}`;
	};
	await render(
		`<script>
			let { ask } = $props();
			let id = $state(1);
			let item = $derived(await ask(id));
		</script>
		<svelte:boundary>
			<text id="item">{item} {await ask(id)}</text>
			{#snippet pending()}<text>waiting</text>{/snippet}
		</svelte:boundary>
		<view id="next" ontap={() => id++}></view>`,
		{ ask },
	);
	for (let turn = 0; turn < 10; turn++) await rest();
	expect(print(page)).toContain("item 1 item 1");
	tap("next");
	for (let turn = 0; turn < 10; turn++) await rest();
	expect(print(page)).toContain("item 2 item 2");
	expect([reads, resets]).toEqual([4, 0]);
});
