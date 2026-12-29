import { expect, test } from "bun:test";
import { originalPositionFor, type SourceMapInput, TraceMap } from "@jridgewell/trace-mapping";
import { compile } from "svelte/compiler";
import { elementProps } from "../src/element-props.js";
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

test("marks what listens to a long press, only while it has a handler", () => {
	const inline = convert(`<view ontap={go} onlongpress={() => hold()} />`);
	expect(inline).toContain("<x-view data-sveltynx-hold role=");
	expect(inline).toContain("onlongpress={() => hold()}");
	expect(inline).toContain(`import "@sveltynx/kit/long-press";`);
	const given = "<script>let { onlongpress } = $props()</script>";
	expect(convert(`${given}<view {onlongpress} />`)).toContain(
		`<x-view data-sveltynx-hold={(onlongpress) ? "" : undefined} onlongpress={onlongpress}`,
	);
	expect(convert("<button onlongpress={hold}>a</button>")).toContain(
		`<button data-sveltynx-hold={(hold) ? "" : undefined} data-sveltynx-box onlongpress={hold}>`,
	);
	expect(convert("<view oncatchlongpress={hold} />")).toContain("event.stopPropagation(); (hold)");
	expect(convert("<view ontap={go} />")).not.toContain("long-press");

	expect(convert("<script>let { ...rest } = $props()</script><view {...rest} />")).toContain(
		`import "@sveltynx/kit/long-press";`,
	);
	const hold = () => {};
	expect(webProps({ onlongpress: hold })).toEqual({ onlongpress: hold, "data-sveltynx-hold": "" });
	expect(webProps({ onlongpress: undefined })).toEqual({ onlongpress: undefined });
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

test("a field can have both the enter key and all keys", () => {
	const code = convert(
		"<input onconfirm={next} onkeydown={(event) => key(event)} /><button ontap={go}><text>a</text></button>",
	);
	expect(code).toContain(`onkeydowncapture={(event) => { if (event.key === "Enter"`);
	expect(code).toContain("onkeydown={(event) => key(event)}");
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

test("says what a picture shows, as the browser's own is out of reach", () => {
	const plain = convert(`<image src="a" alt="A boat" />`.replace("<image", "<view /><image"));
	expect(plain).toContain(`aria-label={"A boat" || undefined} role={"A boat" ? "img" : undefined}`);
	const given = convert(`<view /><image src="a" alt={name} role="button" />`);
	expect(given).toContain(`aria-label={(name) || undefined} role="button"`);
	expect(convert(`<view /><image src="a" alt="The {name}" />`)).toContain("`The ${name}`");
	expect(webProps({ alt: "A boat" })).toEqual({ "aria-label": "A boat", role: "img" });
	expect(webProps({ alt: "" })).toEqual({});
});

const page = (body: string) =>
	`<script>\n\timport { Image, ScrollView, Text, View } from "@sveltynx/kit/components";\n</script>\n${body}`;

test("writes the browser's element for a component that is one element", () => {
	const code = convert(
		page(
			`<View class="box" ontap={go}><Text maxLines={2}>a</Text><Image src="b" /></View><style>.box > text { color: red }</style>`,
		),
	);
	expect(code).toContain(
		`<x-view role="button" tabindex="0" data-sveltynx-tap class="box" onclick={go}>`,
	);
	expect(code).toContain(`<x-text text-maxline={2}>a</x-text>`);
	expect(code).toContain(`<x-image mode="aspectFill" src="b" ></x-image>`);
	expect(code).toContain(".box > x-text");
	expect(convert(page(`<Image src="b" />`))).toContain("<x-image");
});

test("keeps the place in the file that was written", () => {
	const source = page(`<View>\n\t<ScrollView orientation="horizontal" onscroll={go} />\n</View>`);
	const web = toWeb(source, "Test.svelte");
	const at = (text: string, within: string) => {
		const before = within.slice(0, within.indexOf(text)).split("\n");
		return { line: before.length, column: before.at(-1)?.length ?? 0 };
	};
	const map = new TraceMap(web?.map as unknown as SourceMapInput);
	const found = originalPositionFor(map, at("go}", web?.code ?? ""));
	expect(found).toMatchObject(at("go}", source));
});

test("keeps what {@attach} and a remote form put in a spread", () => {
	const key = Symbol("@attach");
	const attach = () => {};
	expect(webProps({ [key]: attach, class: "a" } as never)).toEqual({ [key]: attach, class: "a" });
	expect(elementProps("view", { [key]: attach } as never)).toEqual({ [key]: attach });
});
