import type { Component, ComponentConstructorOptions, Snippet, SvelteComponent } from "svelte";

export interface TabItem {
	/** The tab's first page. Pages under this address open inside the tab. */
	href: string;
	label: string;
}

export interface TabsProps<Item extends TabItem> {
	/** The tabs. An item can have more fields, for `icon` to use. */
	items: readonly Item[];
	children: Snippet;
	/** Draws a tab's icon. */
	icon?: Snippet<[item: Item, active: boolean]>;
	class?: string;
}

/** Svelte calls a component. The editor reads a component with a type parameter as a class. */
type GenericComponent = (...args: Parameters<Component>) => ReturnType<Component>;

/**
 * The tabs at the bottom of the app. Put it in the outermost layout, around its children. On the
 * phone each tab keeps its own screens, and on the website the tabs are links.
 *
 * Colors: `--tab-bar-background`, `--tab-bar-border`, `--tab-color`, `--tab-active-color`.
 */
export declare const Tabs: GenericComponent & {
	new <Item extends TabItem>(
		options: ComponentConstructorOptions<TabsProps<Item>>,
	): SvelteComponent<TabsProps<Item>>;
};

/**
 * While it is on the page, the phone's back button and gesture call `onback` instead of leaving the
 * screen. On the website the escape key does.
 */
export declare const BackHandler: Component<{ onback: () => void }>;

export interface ListProps<Item> {
	items: readonly Item[];
	/** Draws a row. Its elements show other items while the user scrolls. */
	row: Snippet<[item: Item, index: number]>;
	/** What makes an item itself, for when the list changes. Its `id`, unless this says otherwise. */
	key?: (item: Item, index: number) => string | number;
	/** Scrolls with the rows, above them. */
	header?: Snippet;
	/** A row's usual height in pixels, for the rows that were not drawn yet. */
	estimatedHeight?: number;
	/** The user is near the end, so it is time to load more. */
	onend?: () => void;
	class?: string;
	style?: string;
}

/** A long list. On the phone it only has elements for the rows in sight. It needs a height. */
export declare const List: GenericComponent & {
	new <Item>(
		options: ComponentConstructorOptions<ListProps<Item>>,
	): SvelteComponent<ListProps<Item>>;
};

/**
 * A line icon on a 24 by 24 grid, in the color of the text around it. `path` is what `d` has in
 * sets such as Lucide's. Icons of several lines take an array.
 */
export declare const Icon: Component<{
	path: string | string[];
	size?: number;
	class?: string;
	style?: string;
}>;
