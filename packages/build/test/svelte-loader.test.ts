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
		};
		svelteLoader.call(context, source);
	});

test("writes nested selectors without :where, which Lynx drops", async () => {
	const css = await cssOf(
		`<view class="a"><text class="b">x</text></view><style>.a .b { color: red; }</style>`,
	);
	expect(css).toMatch(/^\s*\.a(\.svelte-\w+) \.b\1 \{/);
});
