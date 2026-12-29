import type { Component, ComponentConstructorOptions, Snippet, SvelteComponent } from "svelte";
import type { Attachment } from "svelte/attachments";
import type { AriaAttributes, AriaRole, ClassValue } from "svelte/elements";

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

/** A tap on the phone, and a click on the website. */
export type TapEvent = Event & { currentTarget: EventTarget & HTMLElement };

/** Svelte calls a component. The editor reads a component with a type parameter as a class. */
type GenericComponent = (...args: Parameters<Component>) => ReturnType<Component>;

/**
 * What is under the tabs, without a look: it keeps the screens of each tab on the phone and finds the
 * active tab on the website. `Tabs` is this with a bar.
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

/** Lines as `d` has them in an SVG path. An icon of several takes an array. */
export type IconPath = string | readonly string[];

/**
 * A line icon on a 24 by 24 grid, in the color of the text around it. `path` is what `d` has in
 * sets such as Lucide's. Icons of several lines take an array.
 */
export declare const Icon: Component<{
	path: IconPath;
	size?: number;
	class?: string;
	style?: string;
}>;

export interface ShapeProps {
	/** What `d` has in an SVG path. Several paths take an array. */
	path: IconPath;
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
	/**
	 * Makes it glass on Android 13 and later: an edge this many pixels wide bends what is behind it, and
	 * catches light. 16 suits a button. With a small `radius` more of it is to be seen. iOS and the website
	 * leave it out.
	 */
	lens?: number;
	class?: string;
	style?: string;
}

/**
 * A view that blurs what is behind it, for bars that float over a page. Its background color is the
 * tint over the blur, so give it one that is partly clear. On the web it is `backdrop-filter`. On
 * the phone it is the system's blur, as Lynx has none. Before Android 12 only the tint shows.
 */
export declare const Blur: Component<BlurProps>;

/** What draws the controls on each platform. `design` in `sveltynx.config.js` takes the same. */
export interface Designs {
	/**
	 * - `material`: Material 3's own controls.
	 * - `glass`: after iOS, with controls that blur the page behind them and bars that float.
	 * - `liquid-glass`: the same, and the edge of the glass bends what is behind it, catches light and
	 *   lights up under the finger, and the page blurs away under the bars. It needs Android 13. Before
	 *   that it looks like `glass`. It is also more to draw.
	 * - `drawn`: with CSS, as on the website.
	 */
	android: "material" | "glass" | "liquid-glass" | "drawn";
	/** `system` has SwiftUI's and UIKit's own controls, and `drawn` is as on the website. */
	ios: "system" | "drawn";
}

/**
 * How the controls look. An app chooses it with `design` in `sveltynx.config.js`. This is for one that
 * lets its user choose, or that shows something else for each.
 */
export declare const design: {
	/** The one in use on this platform. The website's is `drawn`. */
	readonly current: Designs["android" | "ios"];
	/** Changes it at once, until the app is closed: `design.set({ android: "liquid-glass" })`. */
	set(next: Partial<Designs>): void;
};

/*
 * The controls. On the phone they are the platform's own, and on the website they are drawn with CSS.
 * Everywhere they have the colors of the app's `src/theme.json`, light and dark.
 */

interface ControlProps {
	/** `false` draws it as on the website, also where the platform has its own. */
	native?: boolean;
	/** Added to its classes. */
	class?: string;
}

export interface ButtonProps extends ControlProps, Pick<ElementProps, "id" | "role"> {
	/** The text. An icon alone needs an `aria-label`. */
	children?: Snippet;
	ontap?: ((event: TapEvent) => unknown) | null | undefined;
	/**
	 * Comes before the text. The platform's button cannot show it, so the button is then drawn, except on
	 * iOS with a `systemImage`.
	 */
	icon?: Snippet;
	/** SF Symbol for the iOS button, in the place of `icon`. */
	systemImage?: string;
	/** Material has no button of glass, so `glass` is drawn there. */
	variant?: "default" | "secondary" | "destructive" | "outline" | "ghost" | "glass";
	size?: "default" | "sm" | "lg" | "icon";
	/** `submit` sends the form it is in. It is drawn, as the platform's button cannot do that. */
	type?: "button" | "submit";
	/** Makes it a link, which is drawn. */
	href?: string;
	disabled?: boolean;
	"aria-label"?: string;
}

/** A button or a link: SwiftUI's on iOS and Material's on Android. */
export declare const Button: Component<ButtonProps>;

export interface CheckedProps extends ControlProps {
	/** Use `bind:checked`. */
	checked?: boolean;
	/** The text next to it, which a screen reader says too. */
	label?: string;
	/** Its name in a form, which gets `on` when it is checked. */
	name?: string;
	disabled?: boolean;
	/** The user changed it. */
	onchange?: (checked: boolean) => void;
}

/** An on and off switch: `<Switch bind:checked label="Wi-Fi" />`. */
export declare const Switch: Component<CheckedProps, object, "checked">;

/** A box that is checked or not. */
export declare const Checkbox: Component<CheckedProps, object, "checked">;

export interface HeaderItem {
	/** What it says, or what a screen reader says when it shows an icon. */
	label: string;
	/** Lines on a 24 by 24 grid, as `Icon` takes them. iOS draws them if there is no `systemImage`. */
	icon?: IconPath;
	/** An SF Symbol, for iOS. */
	systemImage?: string;
	/** The page that it opens, in place of `onPress`. */
	href?: string;
	onPress?: () => void;
	/** Opens a menu of these in place of `onPress`. */
	menu?: readonly Omit<HeaderItem, "href">[];
	disabled?: boolean;
	destructive?: boolean;
}

export interface HeaderProps extends ControlProps {
	title: string;
	/** Shows an arrow that leads back. This is where it goes if no screen is under this one. */
	back?: string;
	/** Buttons at the end. */
	items?: readonly HeaderItem[];
	/** Buttons before the title, such as one that opens the menu. */
	leadingItems?: readonly HeaderItem[];
	/** A larger title, on a line of its own. */
	large?: boolean;
	/** The bar floats over a map or a photo and takes no room. Only its buttons show. */
	transparent?: boolean;
	/** The color of the buttons, on iOS. */
	tint?: string;
	/** Comes before the title. The system's bar takes only buttons, so with this the bar is drawn. */
	start?: Snippet;
	/** Comes at the end. As with `start`, the bar is then drawn. */
	actions?: Snippet;
}

/**
 * The top of a screen: UIKit's navigation bar on iOS and Material's top app bar on Android.
 *
 * `--header-title-font`, `--header-title-size` and `--header-title-weight` change the title where the
 * bar is drawn: on the website, and with `start`, `actions` or `native={false}`.
 */
export declare const Header: Component<HeaderProps>;

export interface ProgressProps extends ControlProps {
	/** From 0 to 100. Leave it out when you do not know how far it is, and it moves by itself. */
	value?: number;
	/** What a screen reader says. */
	"aria-label"?: string;
}

/** A bar that fills up. */
export declare const Progress: Component<ProgressProps>;

export interface SpinnerProps extends ControlProps {
	size?: "sm" | "default" | "lg";
	/** What a screen reader says. */
	"aria-label"?: string;
}

/** Shows that something is loading. */
export declare const Spinner: Component<SpinnerProps>;

export interface Choice<Value extends string> {
	value: Value;
	label: string;
}

export interface SegmentsProps<Value extends string> extends ControlProps {
	items: readonly Choice<Value>[];
	/** Use `bind:value`. */
	value?: NoInfer<Value>;
	/** The user chose another. */
	onchange?: (value: Value) => void;
}

/** A few choices side by side, such as the parts of a page. */
export declare const Segments: GenericComponent & {
	new <Value extends string>(
		options: ComponentConstructorOptions<SegmentsProps<Value>>,
	): SvelteComponent<SegmentsProps<Value>>;
};

export interface SelectProps<Value extends string> extends SegmentsProps<Value> {
	label?: string;
	/** What it shows until something is chosen. */
	placeholder?: string;
	/** Its name in a form. */
	name?: string;
	disabled?: boolean;
}

/** A choice from a list: the system's menu on the phone, and a list under the field on the website. */
export declare const Select: GenericComponent & {
	new <Value extends string>(
		options: ComponentConstructorOptions<SelectProps<Value>>,
	): SvelteComponent<SelectProps<Value>>;
};

export interface TabsItem extends TabItem {
	/** An SF Symbol, for iOS. */
	systemImage?: string;
	/** Lines on a 24 by 24 grid for the system's bars, if the item's `icon` is not that already. */
	iconPath?: IconPath;
}

export interface TabsProps<Item extends TabsItem> extends ControlProps {
	/** The tabs. An item can have more fields, for `icon` to use. */
	items: readonly Item[];
	children: Snippet;
	/** Draws a tab's icon where the bar is drawn. The system's bars take lines: an `icon` or `iconPath` of the item. */
	icon?: Snippet<[item: Item, active: boolean]>;
}

/** The tabs at the bottom of the app. Put it in the outermost layout, around its children. */
export declare const Tabs: GenericComponent & {
	new <Item extends TabsItem>(
		options: ComponentConstructorOptions<TabsProps<Item>>,
	): SvelteComponent<TabsProps<Item>>;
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

/** An event with something to tell in `detail`, such as how big the picture is that has come. */
export type DetailEvent<Detail> = Event & {
	currentTarget: EventTarget & HTMLElement;
	detail: Detail;
};

type Handler<Kind> = ((event: Kind) => unknown) | null | undefined;
type TouchHandler = Handler<TouchEvent & { currentTarget: EventTarget & HTMLElement }>;
type MouseHandler = Handler<MouseEvent & { currentTarget: EventTarget & HTMLElement }>;
type PlainHandler = Handler<TapEvent>;

/**
 * What `View`, `Text`, `Image` and `ScrollView` take. It has only what the phone knows too, so that
 * `onclick` is a mistake here: a tap is `ontap` everywhere.
 */
export interface ElementProps extends Omit<AriaAttributes, "aria-level"> {
	/** How deep a heading is. In quotes too, as HTML writes it. */
	"aria-level"?: number | `${number}` | null;
	id?: string | null;
	class?: ClassValue | null;
	style?: string | null;
	/** What it is to a screen reader. */
	role?: AriaRole | null;
	/** For the keyboard of a website. What has an `ontap` is reached without it. */
	tabindex?: number | null;
	/** `false` lets touches through to what is under it, on the phone. A website has `pointer-events`. */
	"user-interaction-enabled"?: boolean | null;
	/** A tap on the phone, and a click on the website. */
	ontap?: PlainHandler;
	/** Like `ontap`, but the elements around this one do not hear it. */
	oncatchtap?: PlainHandler;
	/** A tap on its way down to the element that was touched. */
	"oncapture-bindtap"?: PlainHandler;
	/** Like `oncapture-bindtap`, and nothing further down hears it. */
	"oncapture-catchtap"?: PlainHandler;
	/** A finger that stays for half a second, or a mouse on the website. No tap follows. */
	onlongpress?: PlainHandler;
	ontouchstart?: TouchHandler;
	ontouchmove?: TouchHandler;
	ontouchend?: TouchHandler;
	ontouchcancel?: TouchHandler;
	/** A mouse, on a website and in a desktop app. */
	onmouseenter?: MouseHandler;
	onmouseleave?: MouseHandler;
	onmousedown?: MouseHandler;
	onmousemove?: MouseHandler;
	onmouseup?: MouseHandler;
	onanimationstart?: PlainHandler;
	onanimationiteration?: PlainHandler;
	onanimationend?: PlainHandler;
	ontransitionend?: PlainHandler;
	/** The element got a place or another size. */
	onlayoutchange?: Handler<
		DetailEvent<{ width: number; height: number; top: number; left: number }>
	>;
	[data: `data-${string}`]: unknown;
	/** `{@attach}`, which gets the element. */
	[attachment: symbol]: Attachment<HTMLElement> | false | null | undefined;
}

export interface ViewProps extends ElementProps {
	children?: Snippet;
}

/**
 * A box: Lynx's `<view>`. It lays its children out with flexbox, in a column unless its style says
 * otherwise. The build writes the element in its place, so it costs nothing to have the types.
 */
export declare const View: Component<ViewProps, HTMLElement>;

export interface TextProps extends ElementProps {
	children?: Snippet;
	/** The most lines it has. What is longer ends in three dots. */
	maxLines?: number;
	/** Lets the user select the words. */
	selectable?: boolean;
}

/** Lynx's `<text>`. Words on a page are always inside one. */
export declare const Text: Component<TextProps, HTMLElement>;

export interface ImageProps extends ElementProps {
	/** An imported picture, an address, or a path such as `/logo.png` for a file in `static`. */
	src: string;
	/** How the picture fits its box. `aspectFill` unless you say otherwise, which covers the box. */
	mode?: "scaleToFill" | "aspectFit" | "aspectFill" | "center";
	/** What a screen reader says. Without it the picture is decoration. */
	alt?: string;
	/** How much blur, such as `8px`. */
	blurRadius?: string;
	/** Gives all of the picture this color, on the phone, such as for an icon. */
	tintColor?: string;
	/** `false` shows only the first picture of one that moves, on the phone. */
	autoplay?: boolean;
	/** How many times one that moves plays, on the phone. */
	loopCount?: number;
	/** One that moves starts to, on the phone. */
	onstartplay?: PlainHandler;
	onload?: Handler<DetailEvent<{ width: number; height: number }>>;
	onerror?: Handler<DetailEvent<{ errMsg: string }>>;
}

/** Lynx's `<image>`. It needs a width and a height from its style. */
export declare const Image: Component<ImageProps, HTMLElement>;

export type ScrollEvent = DetailEvent<{
	scrollTop: number;
	scrollLeft: number;
	scrollHeight: number;
	scrollWidth: number;
}>;

export interface ScrollViewProps extends ElementProps {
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
	onscroll?: Handler<ScrollEvent>;
	onscrolltoupper?: Handler<ScrollEvent>;
	onscrolltolower?: Handler<ScrollEvent>;
	/** It stands still again. */
	onscrollend?: Handler<ScrollEvent>;
}

/** Lynx's `<scroll-view>`: a part that scrolls. It needs a height, or `flex: 1` in a column. */
export declare const ScrollView: Component<ScrollViewProps, HTMLElement>;
