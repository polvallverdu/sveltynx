import type { Component } from "svelte";
import { mount } from "svelte";
import { LynxNode } from "./node.js";
import renderer, { setPage } from "./renderer.js";

/** Makes `App` the page. Call it once, in the app's entry file. */
export function createApp<Props extends Record<string, unknown>>(
	App: Component<Props>,
	props?: Props,
): void {
	(globalThis as Record<string, unknown>).renderPage = () => {
		const page = __CreatePage("0", 0);
		__SetCSSId([page], 0);
		setPage(page);
		mount(App, {
			target: new LynxNode("element", "page", page),
			renderer,
			props: props ?? ({} as Props),
		});
		__FlushElementTree(page);
	};
}
