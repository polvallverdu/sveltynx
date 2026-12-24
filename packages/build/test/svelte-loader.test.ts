import { expect, test } from "bun:test";
import svelteLoader from "../src/svelte-loader.js";

const cssOf = (source: string) =>
	new Promise<string>((resolve, reject) => {
		const context = {
			resourcePath: "/app/Test.svelte",
			resourceQuery: "?sveltynx-css",
			context: "/app",
			mode: "production",
			utils: { contextify: (_: string, request: string) => request },
			callback: (error: Error | null, code = "") => (error ? reject(error) : resolve(code)),
			emitWarning() {},
			getOptions: () => ({}),
		};
		svelteLoader.call(context, source);
	});

test("writes nested selectors without :where, which Lynx drops", async () => {
	const css = await cssOf(
		`<view class="a"><text class="b">x</text></view><style>.a .b { color: red; }</style>`,
	);
	expect(css).toMatch(/^\s*\.a(\.svelte-\w+) \.b\1 \{/);
});

const jsOf = (source: string, hot: boolean) =>
	new Promise<string>((resolve, reject) => {
		const context = {
			resourcePath: "/app/Test.svelte",
			resourceQuery: "",
			context: "/app",
			mode: "development",
			hot,
			utils: { contextify: (_: string, request: string) => request },
			callback: (error: Error | null, code = "") => (error ? reject(error) : resolve(code)),
			emitWarning() {},
			getOptions: () => ({}),
		};
		svelteLoader.call(context, source);
	});

test("replaces components with Rspack's hot update, which hands over no module", async () => {
	const js = await jsOf(`<script>let n = $state(0);</script><text>{n}</text>`, true);
	expect(js).not.toContain("import.meta.hot.");
	expect(js).toContain("import.meta.webpackHot");
	expect(js).toMatch(/\$\$hot\.data\.component\[\$\.HMR\]\.update\(Test\)/);
	expect(js).toMatch(/\$\$hot\.dispose\(function \(data\) \{ data\.component = Test; \}\);/);
	expect(js).toContain("$$hot.accept();");
	expect(await jsOf(`<text>x</text>`, false)).not.toContain("webpackHot");
});

test("keeps a component's code when only its style changes", async () => {
	const red = await jsOf(`<text class="a">x</text><style>.a { color: red; }</style>`, true);
	const blue = await jsOf(`<text class="a">x</text><style>.a { color: blue; }</style>`, true);
	expect(red).toBe(blue);
});
