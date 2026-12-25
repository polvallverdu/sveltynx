import { expect, test } from "bun:test";
import { compile } from "svelte/compiler";
import { toNative } from "../src/to-native.js";

const convert = (source: string) => {
	const { code } = toNative(source, "Test.svelte");
	compile(code, { experimental: { customRenderer: "renderer" } });
	return code;
};
const script = "<script>let a = $state(''); let o = $state({ b: 1 });</script>";

test("writes bind:value as a value and a listener", () => {
	expect(convert(`${script}<input bind:value={a} />`)).toContain(
		"value={a} oninput={(event) => { const __typed = event.currentTarget.value; a = __typed; if (!Object.is(a, __typed)) event.write(a); }}",
	);
	expect(convert(`${script}<textarea bind:value={o.b}></textarea>`)).toContain("o.b = __typed;");
});

test("keeps the component's own listener, and reads numbers as numbers", () => {
	const code = convert(`${script}<input type="number" oninput={(e) => a} bind:value={o.b} />`);
	expect(code).toContain("Number(event.currentTarget.value)");
	expect(code).toContain("((e) => a)?.(event)");
	expect(code.match(/oninput/g)).toHaveLength(1);
});

test("uses a pair of functions", () => {
	expect(convert(`${script}<input bind:value={() => a, (v) => (a = v)} />`)).toContain(
		"const __typed = event.currentTarget.value; ((v) => (a = v))(__typed); if (!Object.is((() => a)(), __typed)) event.write((() => a)());",
	);
});

test("explains that the phone has no checkbox", () => {
	expect(() => toNative(`\n<input type="checkbox" bind:checked={a} />`, "A.svelte")).toThrow(
		/Checkbox or Switch component \(A.svelte:2\)/,
	);
});

test("leaves the head to the website", () => {
	expect(convert("<svelte:head><title>a</title></svelte:head><view />")).toBe("<view />");
});

test("reads `page` from the component's own screen", () => {
	const code = convert(
		`<script>\n\timport { navigating, page as current } from "$app/state";\n</script>\n<view id={current.url} />`,
	);
	expect(code).toContain(
		`import { navigating, screenPage as __screenPage } from "$app/state"; const current = __screenPage();`,
	);
});

test("a text over several lines of the file is one on the screen, as in a browser", () => {
	const source = '<text class="a\n\tb">\n\tone\n\t\ttwo {name}\n\tthree\n</text>';
	expect(toNative(source).code).toBe('<text class="a\n\tb"> one two {name} three </text>');
	expect(toNative(source, undefined, true).code).toBe(source);
	const kept = `<svelte:options preserveWhitespace />${source}`;
	expect(toNative(kept).code).toBe(kept);
});
