import type { Component } from "svelte";
import { mount } from "svelte";
import renderer, { setPage } from "./renderer.js";

/** Makes `App` the page. Call it once, in the app's entry file. */
export function createApp<Props extends Record<string, unknown>>(
	App: Component<Props>,
	props?: Props,
): void {
	(globalThis as Record<string, unknown>).renderPage = () => {
		const page = __CreatePage("0", 0);
		__SetCSSId([page], 0);
		mount(App, {
			target: setPage(page),
			renderer,
			props: props ?? ({} as Props),
		});
		__FlushElementTree(page);
	};
}
