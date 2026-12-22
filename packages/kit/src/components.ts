import type { Component, ComponentConstructorOptions, Snippet, SvelteComponent } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

export interface TabItem {
	/** The tab's first page. Pages under this address open inside the tab. */
	href: string;
	label: string;
}

/** What `TabHost` gives the bar it draws. */
export interface TabBarState<Item extends TabItem> {
	items: readonly Item[];
	/** The `href` of the open tab. */
	active: string | undefined;
	/**
	 * Call it from the `ontap` of a tab that is a link: `ontap={(event) => open?.(event, item.href)}`.
	 * On the phone it opens the tab. On the website it is `undefined`, and the link does it.
	 */
	open: ((event: unknown, href: string) => void) | undefined;
}

export interface TabHostProps<Item extends TabItem> {
	/** The tabs. An item can have more fields, for the bar to use. */
	items: readonly Item[];
	/** Draws the bar. It sits at the bottom, and the keyboard takes its place on the phone. */
	bar: Snippet<[state: TabBarState<Item>]>;
	children: Snippet;
}

/** Svelte calls a component. The editor reads a component with a type parameter as a class. */
type GenericComponent = (...args: Parameters<Component>) => ReturnType<Component>;

/**
 * What is under the tabs, without a look: it keeps the screens of each tab on the phone and finds the
 * active tab on the website. Copy `Tabs` with `sveltynx add tabs` to get a bar.
 *
 * `--tab-bar-height` is the bar's height on the website, `65px` at first.
 */
export declare const TabHost: GenericComponent & {
	new <Item extends TabItem>(
		options: ComponentConstructorOptions<TabHostProps<Item>>,
	): SvelteComponent<TabHostProps<Item>>;
};

export interface DrawerHostProps {
	/** Whether the menu is open. Use `bind:open`, or `getDrawer()` in a page. */
	open?: boolean;
	/** On the phone, the page behind gets smaller while the menu is open. `false` only darkens it. */
	shrink?: boolean;
	/**
	 * The page slides to the right as a card, and the menu is under it, in place of coming over the
	 * page. The default on iOS, and only there for now.
	 */
	reveal?: boolean;
	/** What is in the menu. */
	drawer: Snippet;
	children: Snippet;
	/** Added to the menu: its color and shape. */
	class?: string;
}

/**
 * A menu that comes from the left, without a look: it moves, takes the drag and the back button, and
 * closes on a link. Copy `Drawer` with `sveltynx add drawer` to get a panel. `getDrawer()` opens it
 * from a page.
 *
 * `--drawer-width` and `--drawer-backdrop` change its size and the dark behind it.
 */
export declare const DrawerHost: Component<DrawerHostProps, object, "open">;

/** The `<Drawer>` around a page, to open it with `getDrawer().open = true`. Call it like `getContext`. */
export declare function getDrawer(): { open: boolean };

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

export interface ShapeProps {
	/** What `d` has in an SVG path. Several paths take an array. */
	path: string | string[];
	/** The grid the path is drawn on, as SVG writes it: `"0 0 100 40"`. It stretches to the box. */
	viewBox: string;
	/** Fills the path instead of drawing its line. */
	fill?: boolean;
	/** The line's width in pixels, which does not stretch. 2, unless you say otherwise. */
	strokeWidth?: number;
	class?: string;
	style?: string;
}

/**
 * A path in the color of the text around it, stretched to the size its classes give it: a chart, a
 * wave, the edge of a picture.
 */
export declare const Shape: Component<ShapeProps>;

export interface BlurProps {
	children?: Snippet;
	/** How many pixels of blur. 20, unless you say otherwise. */
	radius?: number;
	class?: string;
	style?: string;
}

/**
 * A view that blurs what is behind it, for bars that float over a page. Its background color is the
 * tint over the blur, so give it one that is partly clear. On the web it is `backdrop-filter`. On
 * the phone it is the system's blur, as Lynx has none. Before Android 12 only the tint shows.
 */
export declare const Blur: Component<BlurProps>;

/**
 * Whether the copied-in components use the platform's own controls where it has them: Material's on
 * Android and SwiftUI's on iOS. Set `controls.native = false` once, in the outermost layout,
 * for an app that draws all of them. A component's own `native` prop wins.
 */
export declare const controls: {
	native: boolean;
};

export interface SliderProps {
	/** Use `bind:value`. It changes while the user drags. Without one it starts in the middle. */
	value?: number;
	/** 0, unless you say otherwise. */
	min?: number;
	/** 100, unless you say otherwise. */
	max?: number;
	/** How far apart two values are. 1, unless you say otherwise. */
	step?: number;
	disabled?: boolean;
	/** The user let go, or moved it with a key or a screen reader. */
	onchange?: (value: number) => void;
	/** What the slider is for. A screen reader says it. */
	"aria-label"?: string;
	/** What a screen reader says of the value, such as "20 degrees". Without it, how many percent it is. */
	"aria-valuetext"?: string;
	class?: string;
	style?: string;
}

/**
 * A value between two others, chosen with a drag. It takes the whole width.
 *
 * Colors: `--slider-color`, or else `--primary`, and `--slider-track-color`, or else `--input`.
 */
export declare const Slider: Component<SliderProps, object, "value">;

/** What every element of a page takes: `class`, `style`, `ontap`, `role`, `aria-*` and the rest. */
type ElementProps = Omit<HTMLAttributes<HTMLElement>, "children">;

export interface ViewProps extends ElementProps {
	children?: Snippet;
}

/**
 * Lynx's `<view>` as a component, with its props typed: a box that lays its children out with
 * flexbox, in a column unless its style says otherwise. It is the same element, so use whichever
 * reads better.
 */
export declare const View: Component<ViewProps>;

export interface TextProps extends ElementProps {
	children?: Snippet;
	/** The most lines it has. What is longer ends in three dots. */
	maxLines?: number;
	/** Lets the user select the words. */
	selectable?: boolean;
}

/** Lynx's `<text>` as a component. Words on a page are always inside one. */
export declare const Text: Component<TextProps>;

export interface ImageProps extends Omit<ElementProps, "onload" | "onerror"> {
	/** An imported picture, an address, or a path such as `/logo.png` for a file in `static`. */
	src: string;
	/** How the picture fits its box. `aspectFill` unless you say otherwise, which covers the box. */
	mode?: "scaleToFill" | "aspectFit" | "aspectFill" | "center";
	/** What a screen reader says. Without it the picture is decoration. */
	alt?: string;
	onload?: (event: { detail: { width: number; height: number } }) => void;
	onerror?: (event: { detail: { errMsg: string } }) => void;
}

/** Lynx's `<image>` as a component. It needs a width and a height from its style. */
export declare const Image: Component<ImageProps>;

interface ScrollEvent {
	detail: { scrollTop: number; scrollLeft: number; scrollHeight: number; scrollWidth: number };
}

export interface ScrollViewProps extends Omit<ElementProps, "onscroll"> {
	children?: Snippet;
	/** `vertical` unless you say otherwise. */
	orientation?: "vertical" | "horizontal" | "both";
	scrollEnabled?: boolean;
	showsScrollBar?: boolean;
	/** Whether it stretches past its ends, as iOS does. */
	bounces?: boolean;
	/** How near the start, in pixels, `onscrolltoupper` runs. */
	upperThreshold?: number;
	/** How near the end, in pixels, `onscrolltolower` runs. */
	lowerThreshold?: number;
	onscroll?: (event: ScrollEvent) => void;
	onscrolltoupper?: (event: ScrollEvent) => void;
	onscrolltolower?: (event: ScrollEvent) => void;
}

/** Lynx's `<scroll-view>` as a component. It needs a height, or `flex: 1` in a column. */
export declare const ScrollView: Component<ScrollViewProps>;
