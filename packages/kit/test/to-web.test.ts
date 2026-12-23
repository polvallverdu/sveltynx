import { expect, test } from "bun:test";
import { compile } from "svelte/compiler";
import { toWeb } from "../src/to-web.js";
import { webProps } from "../src/web-props.js";

const convert = (source: string) => {
	const result = toWeb(source, "Test.svelte");
	if (!result) throw new Error("not converted");
	// The output must be a component Svelte takes, on both sides.
	compile(result.code, { generate: "server" });
	compile(result.code, { generate: "client" });
	return result.code;
};

test("renames elements, nested and self-closing", () => {
	expect(convert(`<view><view><text>a</text></view><image src="b" /></view>`)).toContain(
		`<x-view><x-view><x-text>a</x-text></x-view><x-image src="b" /></x-view>`,
	);
});

test("renames type selectors, and leaves classes alone", () => {
	const code = convert(
		`<view class="text"><text>a</text></view><style>view > text, .text { color: red }</style>`,
	);
	expect(code).toContain("x-view > x-text, .text { color: red }");
});

test("imports only what the component uses", () => {
	const code = convert(`<script>let a = 1;</script><view>{a}</view>`);
	expect(code).toContain(`import "@sveltynx/kit/elements/view";`);
	expect(code).not.toContain("elements/text");
	expect(code).not.toContain("keyboard");
});

test("makes a tap a click that a keyboard can press", () => {
	const code = convert(`<view ontap={go} />`);
	expect(code).toContain(`role="button" tabindex="0"`);
	expect(code).toContain("onclick={go}");
	expect(convert(`<view role="link" ontap={go} />`)).not.toContain(`role="button"`);
});

test("understands a shorthand handler, and catch", () => {
	expect(convert(`<script>let { ontap } = $props()</script><view {ontap} />`)).toContain(
		"onclick={ontap}",
	);
	expect(convert(`<view oncatchtap={go} />`)).toContain("event.stopPropagation(); (go)?.(event)");
});

test("listens to Lynx's scroll events, which say how far, and to the browser's on HTML", () => {
	const scroll = convert(`<scroll-view onscroll={go} onscrollend={stop} onscrolltolower={more} />`);
	expect(scroll).toContain("onlynxscroll={go} onlynxscrollend={stop} onscrolltolower={more}");
	expect(convert(`<view><textarea onscroll={go}></textarea></view>`)).toContain(" onscroll={go}");
	const go = () => {};
	expect(webProps({ onscroll: go })).toEqual({ onlynxscroll: go });
	expect(webProps({ onscroll: go }, {}, true)).toEqual({ onscroll: go });
});

test("leaves HTML and SVG components as they are", () => {
	expect(toWeb(`<div><input bind:value={a} /></div>`)).toBeNull();
	expect(toWeb(`<svg viewBox="0 0 1 1"><text>a</text></svg>`)).toBeNull();
});

test("keeps links, buttons, forms and fields HTML", () => {
	const code = convert(
		`<script>let a = $state("")</script><form><input bind:value={a} onconfirm={go} /><button ontap={go}><text>Go</text></button></form>`,
	);
	expect(code).toContain("<form data-sveltynx-box><input data-sveltynx-field bind:value={a}");
	expect(code).toContain(`if (event.key === "Enter"`);
	expect(code).toContain("<button data-sveltynx-box onclick={go}>");
	expect(code).not.toContain("tabindex");
	expect(convert("<button ontap={go}>{@render children()}</button>")).toContain(
		"data-sveltynx-box",
	);
});

test("turns taps that come through a spread into clicks", () => {
	const script = "<script>let { ...rest } = $props()</script>";
	expect(convert(`${script}<button {...rest}><text>a</text></button>`)).toContain(
		"{...__webProps(rest, {}, true)}",
	);
	expect(convert(`${script}<view role="link" {...rest} />`)).toContain(
		`{...__webProps(rest, { tabindex: 0, "data-sveltynx-tap": "" })}`,
	);
	const go = () => {};
	expect(webProps({ ontap: go, id: "a", ontapped: undefined }, { role: "button" })).toEqual({
		onclick: go,
		id: "a",
		role: "button",
		ontapped: undefined,
	});
	expect(webProps({ id: "a" }, { role: "button" })).toEqual({ id: "a" });
	let stopped = 0;
	const { onclick } = webProps({ oncatchtap: go }) as { onclick(event: object): void };
	onclick({ stopPropagation: () => stopped++ });
	expect(stopped).toBe(1);
});
