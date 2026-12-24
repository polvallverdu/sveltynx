import { expect, test } from "bun:test";
import { compile } from "svelte/compiler";
import { toElements } from "../src/to-elements.js";

const page = (body: string, names = "Image, ScrollView, Text, View") =>
	`<script>\n\timport { ${names} } from "@sveltynx/kit/components";\n\tlet { rest, on, mode, maxLines, box = $bindable() } = $props();\n</script>\n${body}`;
const convert = (body: string, names?: string, isNative = false) => {
	const code = toElements(page(body, names), "Test.svelte", isNative)?.code ?? "";
	if (code) compile(code, { generate: "client" });
	return code.slice(code.indexOf("</script>") + 10);
};

test("writes the elements, with the names they have for the props", () => {
	expect(convert(`<View class="a"><View><Text {maxLines} selectable>a</Text></View></View>`)).toBe(
		`<view class="a"><view><text text-maxline={maxLines} text-selection>a</text></view></view>`,
	);
	expect(convert(`<ScrollView scrollEnabled={on} upperThreshold={5}>{on}</ScrollView >`)).toBe(
		`<scroll-view scroll-orientation="vertical" enable-scroll={on} upper-threshold={5}>{on}</scroll-view >`,
	);
	expect(convert(`<ScrollView orientation="both" />`)).toBe(
		`<scroll-view scroll-orientation="both" ></scroll-view>`,
	);
});

test("keeps what a component has when nothing says otherwise", () => {
	expect(convert(`<Image src="a" />`)).toBe(`<image mode="aspectFill" src="a" ></image>`);
	expect(convert(`<Image src="a" {mode} />`)).toContain(`mode={(mode) ?? "aspectFill"}`);
	expect(convert(`<Image src="a" mode="center" />`)).not.toContain("aspectFill");
});

test("lets directives, attachments and variables of CSS through", () => {
	const code = convert(
		`<View class:on style:color="red" bind:this={box} --size="2px" {@attach on} />`,
	);
	expect(code).toBe(
		`<view class:on style:color="red" bind:this={box} style:--size="2px" {@attach on} ></view>`,
	);
});

test("gives a spread the element's names when the page runs", () => {
	const code = toElements(page(`<Text {...rest} />`))?.code ?? "";
	expect(code).toContain(`<text {...__elementProps("text", rest)} ></text>`);
	expect(code).toContain(`import { elementProps as __elementProps } from`);
});

test("tells the desktop's engine about scroll bars", () => {
	expect(convert("<ScrollView />", undefined, true)).toContain("scroll-bar-auto-hide={__device.");
	expect(convert("<ScrollView showsScrollBar={on} />", undefined, true)).toContain(
		"scroll-bar-enable={on}",
	);
	expect(convert("<ScrollView showsScrollBar={on} />", undefined, true)).not.toContain(
		'=== "desktop"',
	);
});

test("knows another name for them, and leaves alone what is not theirs", () => {
	expect(convert("<Box />", "View as Box")).toBe("<view ></view>");
	expect(toElements(page("<List /><view />", "List"))).toBeNull();
	expect(toElements(`<script>import View from "./View.svelte";</script><View />`)).toBeNull();
	// A snippet's own `Text` is what it was given.
	expect(convert(`{#snippet row(Text)}<Text /><View />{/snippet}`)).toContain("<Text /><view >");
	// Children that come as a prop are for the component.
	expect(toElements(page(`<View children={on} />`))).toBeNull();
	expect(toElements(page(`<View>{#snippet children()}a{/snippet}</View>`))).toBeNull();
});
