import { beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { type Component, flushSync, mount, unmount } from "svelte";
import { compile } from "svelte/compiler";
import { type FakeElement, find, flushes, log, print, resetLog } from "./engine.js";

const { default: renderer, desktopElementFrame, setPage } = await import("../src/renderer.js");

let page: FakeElement;
let root: ReturnType<typeof setPage>;
beforeEach(() => {
	page = __CreatePage("0", 0) as unknown as FakeElement;
	root = setPage(page as never);
	resetLog();
});

async function render(source: string, props: Record<string, unknown> = {}) {
	const { js } = compile(source, {
		filename: "Test.svelte",
		experimental: { customRenderer: path.resolve(import.meta.dir, "../src/renderer.ts") },
	});
	const folder = await mkdtemp(path.join(import.meta.dir, ".tmp-"));
	try {
		await Bun.write(path.join(folder, "Test.js"), js.code);
		const { default: Test } = (await import(path.join(folder, "Test.js"))) as {
			default: Component;
		};
		const app = mount(Test, {
			target: root,
			renderer,
			props,
		});
		flushSync();
		return app;
	} finally {
		await rm(folder, { recursive: true });
	}
}

const tap = (id: string, event: unknown = {}) => {
	find(page, id).events["bindEvent:tap"]?.value(event);
	flushSync();
};

test("draws a component", async () => {
	await render(`<view class="a"><text>Hello {1 + 1}</text></view>`);
	expect(print(page)).toBe("<page><view><text>Hello 2</text></view></page>");
	expect(page.children[0]?.attributes.class).toBe("a");
});

test("changes one thing when one value changes", async () => {
	await render(`<script>let n = $state(0)</script>
		<view id="add" ontap={() => n++}><text>{n}</text><text>still</text></view>`);
	resetLog();
	tap("add");
	expect(print(page)).toContain("<text>1</text><text>still</text>");
	expect(log).toEqual(["set text"]);
});

test("puts blocks in their place between siblings", async () => {
	await render(`<script>let a = $state(false); let b = $state(false)</script>
		<view id="a" ontap={() => (a = !a)} /><view id="b" ontap={() => (b = !b)} />
		{#if a}<text>A</text>{/if}{#if b}<text>B</text>{/if}<image />`);
	tap("b");
	expect(print(page)).toContain("<text>B</text><image>");
	tap("a");
	expect(print(page)).toContain("<text>A</text><text>B</text><image>");
	tap("b");
	expect(print(page)).toContain("<text>A</text><image>");
});

test("moves keyed rows without making them again", async () => {
	await render(`<script>let rows = $state([1, 2, 3, 4])</script>
		<view id="turn" ontap={() => (rows = [rows[3], ...rows.slice(0, 3)])} />
		{#each rows as row (row)}<text>{row}</text>{/each}`);
	resetLog();
	tap("turn");
	expect(print(page)).toContain("<text>4</text><text>1</text><text>2</text><text>3</text>");
	expect(log).toEqual(["remove text", "insert text"]);
});

test("flushes once however much changes", async () => {
	await render(`<script>let n = $state(0)</script>
		<view id="add" ontap={() => n++} />{#each { length: 50 } as _}<text class="c{n}">{n}</text>{/each}`);
	await Promise.resolve();
	resetLog();
	tap("add");
	await Promise.resolve();
	expect(flushes).toBe(1);
});

test("a method that fails during its call is refused after it, when there can be a catch", async () => {
	const steps: string[] = [];
	const { Promise: Real } = globalThis;
	Object.assign(globalThis, {
		__InvokeUIMethod(_: unknown, _method: string, _params: unknown, reply: (r: unknown) => void) {
			reply({ code: 1, data: "fail to focus" });
			steps.push("answered");
		},
		Promise: class extends Real<unknown> {
			constructor(
				run: (resolve: (value: unknown) => void, reject: (why: unknown) => void) => void,
			) {
				super((resolve, reject) =>
					run(resolve, (why) => {
						steps.push("refused");
						reject(why);
					}),
				);
			}
		},
	});
	try {
		const answer = root.invoke("focus");
		globalThis.Promise = Real;
		await expect(answer).rejects.toThrow("fail to focus");
		expect(steps).toEqual(["answered", "refused"]);
	} finally {
		globalThis.Promise = Real;
		Reflect.deleteProperty(globalThis, "__InvokeUIMethod");
	}
});

test("only a field with autofocus gets the focus, and not one where it is false", async () => {
	const focused: unknown[] = [];
	Object.assign(globalThis, {
		__InvokeUIMethod(node: FakeElement, method: string) {
			if (method === "focus") focused.push(node.attributes.id);
		},
	});
	try {
		await render(
			`<script>let { off, on } = $props()</script>
			<input id="a" /><input id="b" autofocus={off} /><input id="c" autofocus={on} />`,
			{
				off: false,
				on: true,
			},
		);
		await Promise.resolve();
		expect(focused).toEqual(["c"]);
	} finally {
		Reflect.deleteProperty(globalThis, "__InvokeUIMethod");
	}
});

test("a field shows what the page made of the text, also when that is the value from before", async () => {
	const set: unknown[] = [];
	Object.assign(globalThis, {
		__InvokeUIMethod(_node: FakeElement, method: string, params: Record<string, unknown>) {
			if (method === "setValue") set.push(params.value);
		},
	});
	try {
		// As the build writes `bind:value={text} oninput={() => (text = text.trim())}`.
		await render(`<script>let text = $state("tea")</script>
			<textarea id="a" value={text} oninput={(event) => {
				text = event.currentTarget.value; text = text.trim(); event.write(text);
			}}></textarea>`);
		await Promise.resolve();
		const type = async (value: string) => {
			find(page, "a").events["bindEvent:input"]?.value({ type: "input", detail: { value } });
			flushSync();
			await Promise.resolve();
		};
		await type("teas");
		expect(set).toEqual([]);
		await type("teas\n");
		expect(set).toEqual(["teas"]);
	} finally {
		Reflect.deleteProperty(globalThis, "__InvokeUIMethod");
	}
});

test("a field gets its value once, also when a change comes while the engine sets it", async () => {
	const set: unknown[] = [];
	const { queueMicrotask: real } = globalThis;
	const waiting: (() => void)[] = [];
	Object.assign(globalThis, {
		queueMicrotask: (run: () => void) => waiting.push(run),
		// Lynx runs the promises that wait before a call into it returns. Here an answer changes a class.
		__InvokeUIMethod(node: FakeElement, method: string, params: Record<string, unknown>) {
			if (method !== "setValue") return;
			set.push([node.attributes.id, params.value]);
			if (set.length > 20) throw new Error("The field got its value for ever");
			find(page, "turn").events["bindEvent:tap"]?.value({});
			flushSync();
			for (let run = waiting.shift(); run; run = waiting.shift()) run();
		},
	});
	try {
		await render(`<script>let count = $state(1); let turns = $state(0)</script>
			<view id="turn" class="turn-{turns}" ontap={() => turns++} />
			<view id="add" ontap={() => count++} />
			<input id="a" value={count} /><input id="b" value={count} />`);
		for (let run = waiting.shift(); run; run = waiting.shift()) run();
		expect(set).toEqual([]);
		tap("add");
		for (let run = waiting.shift(); run; run = waiting.shift()) run();
		expect(set).toEqual([
			["a", "2"],
			["b", "2"],
		]);
		expect(find(page, "turn").attributes.class).toBe("turn-2");
	} finally {
		globalThis.queueMicrotask = real;
		Reflect.deleteProperty(globalThis, "__InvokeUIMethod");
	}
});

test("desktop native controls follow nested scroll views and lose their listeners on removal", async () => {
	const host = Object.assign(globalThis, {
		lynx: { __globalProps: { desktopElements: ["desktop-control"] } },
		__InvokeUIMethod(
			node: FakeElement,
			method: string,
			params: Record<string, unknown>,
			reply: (result: { code: number; data: unknown }) => void,
		) {
			const outer = node.attributes.id === "outer";
			if (method === "boundingClientRect") {
				reply({
					code: 0,
					data: outer
						? { left: 0, top: 20, width: 300, height: 200 }
						: { left: 25, top: 70, width: 200, height: 80 },
				});
			} else if (method === "getScrollInfo") {
				reply({ code: 0, data: { scrollX: 0, scrollY: 0 } });
			} else {
				expect(method).toBe("setScrollGeometry");
				geometry.push(params);
				reply({ code: 0, data: null });
			}
		},
	});
	const geometry: Record<string, unknown>[] = [];
	const innerEvents: number[] = [];
	const current = () => geometry.at(-1);
	try {
		root = setPage(page as never);
		await render(
			`<script>
				let { onInner } = $props();
				let shown = $state(true);
			</script>
			<view id="remove" ontap={() => (shown = false)} />
			<scroll-view id="outer">
				<scroll-view id="inner" onscroll={(event) => onInner(event.detail.scrollTop)}>
					{#if shown}<desktop-control />{/if}
				</scroll-view>
			</scroll-view>`,
			{ onInner: (offset: number) => innerEvents.push(offset) },
		);
		await Bun.sleep(0);
		expect(current()).toEqual({ x: 0, y: 0, left: 25, top: 70, width: 200, height: 80 });

		const outer = find(page, "outer");
		const inner = find(page, "inner");
		outer.events["bindEvent:scroll"]?.value({ detail: { scrollLeft: 10, scrollTop: 60 } });
		inner.events["bindEvent:scroll"]?.value({ detail: { scrollLeft: 0, scrollTop: 40 } });
		await Bun.sleep(0);
		expect(current()).toEqual({ x: 10, y: 100, left: 15, top: 20, width: 200, height: 70 });
		expect(innerEvents).toEqual([40]);

		tap("remove");
		await Bun.sleep(0);
		expect(outer.events["bindEvent:scroll"]).toBeUndefined();
		expect(inner.events["bindEvent:scroll"]).toBeDefined();
	} finally {
		Reflect.deleteProperty(host, "lynx");
		Reflect.deleteProperty(host, "__InvokeUIMethod");
	}
});

test("desktop popup anchors use the visible part of a scrolled element", async () => {
	await render(
		'<scroll-view id="scroller"><button id="anchor"><text>Menu</text></button></scroll-view>',
	);
	const anchor = find(page, "anchor");
	let buttonTop = 15;
	const host = Object.assign(globalThis, {
		__InvokeUIMethod(
			node: FakeElement,
			method: string,
			_params: unknown,
			reply: (result: { code: number; data: unknown }) => void,
		) {
			const data =
				node === anchor
					? { left: 20, top: buttonTop, width: 90, height: 30 }
					: { left: 10, top: 20, width: 120, height: 100 };
			expect(method).toBe("boundingClientRect");
			reply({ code: 0, data });
		},
	});
	try {
		expect(await desktopElementFrame(anchor.id)).toEqual({
			left: 20,
			top: 20,
			width: 90,
			height: 25,
		});
		buttonTop = -20;
		expect(await desktopElementFrame(anchor.id)).toBeNull();
	} finally {
		Reflect.deleteProperty(host, "__InvokeUIMethod");
	}
});

test("calls both handlers of a spread and an attribute, and drops them", async () => {
	const calls: string[] = [];
	const app = await render(
		`<script>let { rest, own } = $props()</script><view id="x" {...rest} ontap={own} />`,
		{ rest: { ontouchstart: () => calls.push("spread") }, own: () => calls.push("own") },
	);
	tap("x");
	find(page, "x").events["bindEvent:touchstart"]?.value({});
	expect(calls).toEqual(["own", "spread"]);
	await unmount(app);
	expect(print(page)).toBe("<page></page>");
});

test("ends a text with a most number of lines in three dots", async () => {
	await render(
		`<script>let { max } = $props(); let lines = $state(max); let color = $state("red")</script>
		<view id="more" ontap={() => { lines = undefined; color = "blue" }}></view>
		<text id="plain" text-maxline="1">a</text>
		<text id="styled" style="color: {color}" text-maxline={lines}>a</text>
		<text id="clipped" text-maxline="1" style="text-overflow: clip">a</text>`,
		{ max: 2 },
	);
	const style = (id: string) => find(page, id).attributes.style;
	expect(style("plain")).toBe("text-overflow: ellipsis; ");
	expect(style("styled")).toBe("text-overflow: ellipsis; color: red");
	expect(style("clipped")).toEndWith("text-overflow: clip");
	tap("more");
	expect(style("styled")).toBe("color: blue");
});

test("explains text outside <text>", async () => {
	await expect(render(`<view>loose</view>`)).rejects.toThrow("<Text>loose</Text>");
});

test("lets go of removed elements whose listeners the engine still holds", async () => {
	await render(`<script>let rows = $state(Array.from({ length: 100 }, (_, i) => i)), taps = $state(0)</script>
		<view id="clear" ontap={() => (rows = [])} />
		{#each rows as row (row)}<view class="row" ontap={() => (taps += row)} />{/each}`);
	const rows = page.children.filter((element) => element.attributes.class === "row");
	const listeners = rows.map((element) => element.events["bindEvent:tap"]);
	const elements = rows.map((element) => new WeakRef(element));
	expect(elements).toHaveLength(100);
	rows.length = 0;
	tap("clear");
	resetLog();
	// A few may stay: Bun also keeps what it happens to find on the stack. That changes from one turn to
	// the next, so it gets some turns.
	const left = () => elements.filter((element) => element.deref()).length;
	for (let turn = 0; turn < 10 && (turn === 0 || left() >= 10); turn++) {
		await Bun.sleep(turn);
		Bun.gc(true);
	}
	expect(left()).toBeLessThan(10);
	expect(listeners).toHaveLength(100);
});

test("tells the phone what things are, for its screen reader", async () => {
	await render(`<script>let on = $state(false)</script>
		<a id="link" href="/"><text>Home</text></a>
		<button id="plain"><text>Go</text></button>
		<button id="switch" role="switch" aria-checked={on} aria-label="Dark" ontap={() => (on = !on)}></button>
		<view id="box"></view>
		<image id="photo" src="a.png" alt="A boat" /><image id="line" src="b.png" alt="" />`);
	const of = (id: string) => find(page, id).attributes;
	expect(of("link")).toMatchObject({ role: "link", flatten: false });
	expect(of("plain").role).toBe("button");
	expect(of("switch")).toMatchObject({
		role: "switch",
		"aria-checked": false,
		"accessibility-label": "Dark",
	});
	tap("switch");
	expect(of("switch")["aria-checked"]).toBe(true);
	// Lynx may still draw a plain box into the view around it, which is faster.
	expect(of("box")).not.toHaveProperty("flatten");
	expect(of("photo")).toMatchObject({
		"accessibility-label": "A boat",
		"accessibility-element": true,
	});
	expect(of("line")).toMatchObject({ "accessibility-element": false });
});

test("keeps a hidden field out of the accessibility tree", async () => {
	await render(`<script>let on = $state(false)</script>
		<view id="add" ontap={() => (on = !on)} /><input id="field" type="hidden" disabled={!on} />`);
	tap("add");
	const { attributes } = find(page, "field");
	expect(attributes["accessibility-elements-hidden"]).toBe(true);
	expect(attributes).not.toHaveProperty("disabled");
});

test("picks the keyboard of an input as a browser does", async () => {
	await render(`<script>let mode = $state("numeric")</script>
	<view id="change" ontap={() => (mode = "decimal")}></view>
	<input id="number" type="number" />
	<input id="whole" type="number" inputmode="numeric" />
	<input id="either" inputmode={mode} type="text" />
	<input id="secret" type="password" inputmode="numeric" />
	<input id="mail" type="email" />`);
	const keyboard = (id: string) => find(page, id).attributes.type;
	expect(["number", "whole", "either", "secret", "mail"].map(keyboard)).toEqual([
		"digit",
		"number",
		"number",
		"password",
		"email",
	]);
	tap("change");
	expect(keyboard("either")).toBe("digit");
});

test("gives the phone the name that an element moves under", async () => {
	await render(`<script>let n = $state(1)</script>
		<view id="cover" ontap={() => n++} style="color: red; view-transition-name: {n > 2 ? 'none' : 'cover-' + n}; view-transition-class: {n > 1 ? 'expand' : 'none'}"></view>
		<view id="other" style="color: red"></view>`);
	const cover = find(page, "cover").attributes;
	expect(cover["data-view-transition-name"]).toBe("cover-1");
	expect(cover.flatten).toBe(false);
	expect(cover).not.toHaveProperty("data-view-transition-class");
	tap("cover");
	expect(cover["data-view-transition-name"]).toBe("cover-2");
	expect(cover["data-view-transition-class"]).toBe("expand");
	tap("cover");
	expect(cover["data-view-transition-name"]).toBeNull();
	expect(find(page, "other").attributes).not.toHaveProperty("flatten");
});

test("on a TV, what takes a tap gets a view of its own and the ring, unless the app styles its focus", async () => {
	Object.assign(globalThis, { lynx: { __globalProps: { isTV: true } } });
	try {
		await render(`<button id="plain"><text>A</text></button>
			<a id="styled" href="/b" class="p-2 dark:focus:bg-primary"><text>B</text></a>
			<view id="card" ontap={() => {}} />
			<view id="own" focus-ring="false" ontap={() => {}} />
			<view id="still" />`);
		expect(find(page, "plain").attributes["focus-ring"]).toBe(true);
		expect(find(page, "styled").attributes["focus-ring"]).toBe(false);
		expect(find(page, "card").attributes["focus-ring"]).toBe(true);
		expect(find(page, "card").attributes.flatten).toBe(false);
		expect(find(page, "own").attributes["focus-ring"]).toBe("false");
		expect(find(page, "still").attributes["focus-ring"]).toBeUndefined();
	} finally {
		Reflect.deleteProperty(globalThis, "lynx");
	}
});

test("away from a TV, nothing gets the ring", async () => {
	await render(`<button id="plain"><text>A</text></button><view id="card" ontap={() => {}} />`);
	expect(find(page, "plain").attributes["focus-ring"]).toBeUndefined();
	expect(find(page, "card").attributes["focus-ring"]).toBeUndefined();
});

test("autofocus tells the phone's half, which gives a button a view of its own", async () => {
	await render(
		`<button id="first" autofocus><text>A</text></button><view id="other" autofocus={false} />`,
	);
	expect(find(page, "first").attributes.autofocus).toBe(true);
	expect(find(page, "first").attributes.flatten).toBe(false);
	expect(find(page, "other").attributes.autofocus).toBe(false);
});

test("what a view changes when it gets a new place waits until all views have theirs", async () => {
	const scope = globalThis as unknown as Record<string, unknown>;
	const before = { flush: scope.__FlushElementTree, microtask: scope.queueMicrotask };
	const jobs: (() => void)[] = [];
	// As Lynx does: after each call, also one from inside of another, it runs what is left to do.
	const call = (run: () => void) => {
		run();
		for (let job = jobs.shift(); job; job = jobs.shift()) job();
	};
	const places = new Map<string, unknown>();
	let depth = 0;
	scope.queueMicrotask = (job: () => void) => jobs.push(job);
	scope.__FlushElementTree = () => {
		if (++depth > 5) throw new Error("It never ends");
		// It lays all of them out first, and then gives them their places one by one.
		const views = page.children.map((view) => ({ view, style: view.attributes.style }));
		for (const { view, style } of views) {
			const id = String(view.attributes.id);
			if (places.get(id) === style) continue;
			places.set(id, style);
			const listener = view.events["bindEvent:layoutchange"];
			if (listener) call(() => listener.value({}));
		}
		depth--;
	};
	try {
		let app: Record<string, () => void> = {};
		await render(
			`<script>
				let { ready } = $props();
				let keyboard = $state(0);
				let bar = $state(78);
				ready({ open: () => (keyboard = 300), close: () => (bar = 0) });
				const style = $derived(\`bottom: \${keyboard + bar}px\`);
			</script>
			<view id="one" {style}></view>
			<view id="two" {style} onlayoutchange={() => { if (keyboard) bar = 0; }}></view>
			<view id="three" {style}></view>`,
			{ ready: (functions: typeof app) => (app = functions) },
		);
		call(() => {});
		expect([...places.values()]).toEqual(Array(3).fill("bottom: 78px"));
		call(() => app.open?.());
		expect([...places.values()]).toEqual(Array(3).fill("bottom: 300px"));
	} finally {
		scope.__FlushElementTree = before.flush;
		scope.queueMicrotask = before.microtask;
	}
});
