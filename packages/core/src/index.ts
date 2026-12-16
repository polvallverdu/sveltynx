import type { Component } from "svelte";
import { mount } from "svelte";
import renderer, { setPage } from "./renderer.js";
import { onShellProps, type ShellProps, startProps } from "./shell.js";

/** Makes `App` the page. Call it once, in the app's entry file. */
export function createApp<Props extends Record<string, unknown>>(
	App: Component<Props>,
	props?: Props,
): void {
	(globalThis as Record<string, unknown>).renderPage = () => {
		const page = __CreatePage("0", 0);
		__SetCSSId([page], 0);

		/** `.dark` and `var(--safe-top)` work in every stylesheet below the page. */
		const style = ({ colorScheme = "light", safeArea }: Partial<ShellProps>) => {
			__SetClasses(page, colorScheme);
			const { top = 0, right = 0, bottom = 0, left = 0 } = safeArea ?? {};
			__SetInlineStyles(
				page,
				`--safe-top: ${top}px; --safe-right: ${right}px; --safe-bottom: ${bottom}px; --safe-left: ${left}px`,
			);
		};
		const current = startProps();
		style(current);
		onShellProps((fresh) => {
			style(Object.assign(current, fresh));
			__FlushElementTree();
		});

		mount(App, { target: setPage(page), renderer, props: props ?? ({} as Props) });
		__FlushElementTree(page);
	};
}
