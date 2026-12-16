import type { Component, Snippet } from "svelte";

export interface TabItem {
	/** The tab's first page. Pages under this address open inside the tab. */
	href: string;
	label: string;
}

/**
 * The tabs at the bottom of the app. Put it in the outermost layout, around its children. On the
 * phone each tab keeps its own screens, and on the website the tabs are links.
 *
 * Colors: `--tab-bar-background`, `--tab-bar-border`, `--tab-color`, `--tab-active-color`.
 */
export declare const Tabs: Component<{
	items: TabItem[];
	children: Snippet;
	/** Draws a tab's icon. */
	icon?: Snippet<[item: TabItem, active: boolean]>;
	class?: string;
}>;
