import type { Component, Snippet } from "svelte";
import type { IconName } from "./jetpack-compose.js";
import type { Modifiers } from "./swift-ui-modifiers.js";

/*
 * One set of components for every platform, after Expo UI's `@expo/ui`: SwiftUI on iOS, Jetpack
 * Compose's Material 3 on Android and HTML on the website. The same props mean the same everywhere.
 *
 *   <Button label="Save" onPress={save} />
 *
 * On iOS the views of a `Host` are one SwiftUI tree, so put views that belong together in one, in a
 * `Row` or a `Column`. A view outside a `Host` makes its own. `modifiers` reach SwiftUI only: they
 * are from `@sveltynx/kit/swift-ui/modifiers`, and the other platforms leave them out.
 */

interface View {
	/** SwiftUI's modifiers, on iOS. */
	modifiers?: Modifiers;
	/** Classes, where the platform draws it with an element of the page: Android and the website. */
	class?: string;
}

export interface HostProps extends View {
	children?: Snippet;
	/** As wide as what is in it, where a column would stretch it. */
	matchContents?: boolean | { horizontal?: boolean; vertical?: boolean };
	colorScheme?: "light" | "dark";
	style?: string;
}

export interface StackProps extends View {
	children?: Snippet;
	/** Across the way it goes. */
	alignment?: "start" | "center" | "end";
	/** Between its views, in pixels. */
	spacing?: number;
	style?: string;
}

export interface SpacerProps {
	/** Takes all the room that is left. */
	flexible?: boolean;
	/** Its length along the `Row` or `Column`, or its least one when `flexible`. */
	size?: number;
	modifiers?: Modifiers;
}

export interface TextStyle {
	color?: string;
	fontSize?: number;
	fontWeight?: "normal" | "bold" | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;
	letterSpacing?: number;
	lineHeight?: number;
	textAlign?: "left" | "center" | "right";
}

export interface TextProps extends View {
	/** The words. */
	children?: Snippet;
	textStyle?: TextStyle;
	numberOfLines?: number;
	style?: string;
}

export interface ButtonProps extends View {
	/** What is in it, in place of `label`. */
	children?: Snippet;
	label?: string;
	variant?: "filled" | "outlined" | "text";
	disabled?: boolean;
	onPress?: () => void;
	style?: string;
}

export interface ToggleProps extends View {
	value?: boolean;
	onValueChange?: (value: boolean) => void;
	label?: string;
	disabled?: boolean;
}

export interface TextInputProps extends View {
	value?: string;
	placeholder?: string;
	/** Accessible name for the macOS and web text fields. The placeholder remains visible. */
	"aria-label"?: string;
	onChangeText?: (text: string) => void;
	onSubmitEditing?: (text: string) => void;
	style?: string;
}

export interface BarItem {
	/** What it says, or what a screen reader says when it shows an icon. */
	label: string;
	/** An SF Symbol, for iOS. */
	systemImage?: string;
	/** A path on a 24 by 24 grid, as `Icon` takes it. iOS draws it if there is no `systemImage`. */
	icon?: string | string[];
	onPress?: () => void;
	/** Opens a menu of these in place of `onPress`. */
	menu?: readonly BarItem[];
	disabled?: boolean;
	destructive?: boolean;
}

export interface NavigationBarProps {
	title?: string;
	/** iOS's large title, which shrinks as the page scrolls. */
	large?: boolean;
	/** Shows a back button on the first screen too. Later screens have the system's. */
	onBack?: () => void;
	/** The buttons on the right. */
	items?: readonly BarItem[];
	/** Buttons on the left, after the back button. */
	leadingItems?: readonly BarItem[];
	/** The color of the buttons, on iOS. */
	tint?: string;
	/**
	 * The bar floats over the top of the page, such as over a map or a photo, and takes no room there.
	 * Only its buttons show.
	 */
	transparent?: boolean;
	class?: string;
}

export declare const Host: Component<HostProps>;
export declare const Row: Component<StackProps>;
export declare const Column: Component<StackProps>;
export declare const Spacer: Component<SpacerProps>;
export declare const Text: Component<TextProps>;
export declare const Button: Component<ButtonProps>;
export declare const Switch: Component<ToggleProps, Record<string, never>, "value">;
export declare const Checkbox: Component<ToggleProps, Record<string, never>, "value">;
export declare const TextInput: Component<TextInputProps, Record<string, never>, "value">;
/**
 * The bar at the top of a screen: the system's own on iOS, which the page scrolls behind. Put it
 * first in the page, inside what scrolls.
 */
export declare const NavigationBar: Component<NavigationBarProps>;

export interface SliderProps extends View {
	value?: number;
	onValueChange?: (value: number) => void;
	min?: number;
	max?: number;
	/** The distance between the values it stops at. Without it, anywhere. */
	step?: number;
	disabled?: boolean;
}

export interface PickerOption {
	value: string;
	label?: string;
}
export interface PickerProps extends View {
	options: readonly PickerOption[];
	value?: string;
	onValueChange?: (value: string) => void;
	/** What a screen reader calls it, and what a menu shows above its field on Android. */
	label?: string;
	/** `segmented` shows every option side by side. `menu` opens a list of them. */
	variant?: "segmented" | "menu";
	disabled?: boolean;
}

export interface BottomSheetProps extends View {
	/** Views of this set, such as a `Column` of `Text` and `Button`. */
	children?: Snippet;
	isPresented?: boolean;
	/** The user closed it. */
	onDismiss?: () => void;
	/** Where it rests. Without `medium`, it opens at its full height. */
	detents?: readonly ("medium" | "large")[];
}

export interface DateTimePickerProps extends View {
	/** A moment, in milliseconds since 1970: what `Date.now()` gives. */
	value?: number;
	onValueChange?: (value: number) => void;
	mode?: "date" | "time" | "datetime";
	label?: string;
	disabled?: boolean;
}

export interface CollapsibleProps extends View {
	/** What it hides until it is opened. */
	children?: Snippet;
	label: string;
	isExpanded?: boolean;
	onIsExpandedChange?: (isExpanded: boolean) => void;
}

export interface MenuItem {
	label: string;
	onPress?: () => void;
	/** An SF Symbol, on iOS. */
	systemImage?: string;
	/** One of Material's icons, on Android. */
	icon?: IconName;
	destructive?: boolean;
	disabled?: boolean;
}
export interface MenuProps extends View {
	/** What opens it, in place of a button that says `label`. */
	children?: Snippet;
	items: readonly MenuItem[];
	label?: string;
	systemImage?: string;
}

export declare const Slider: Component<SliderProps, Record<string, never>, "value">;
export declare const Picker: Component<PickerProps, Record<string, never>, "value">;
export declare const BottomSheet: Component<BottomSheetProps, Record<string, never>, "isPresented">;
export declare const DateTimePicker: Component<DateTimePickerProps, Record<string, never>, "value">;
export declare const Collapsible: Component<CollapsibleProps, Record<string, never>, "isExpanded">;
export declare const Menu: Component<MenuProps>;

export interface TabBarItem {
	/** What `active` and `onSelect` call it. */
	href: string;
	label: string;
	/** An SF Symbol, on iOS. */
	systemImage?: string;
	/** A path on a 24 by 24 grid, as `Icon` takes it, on Android. */
	iconPath?: string | readonly string[];
}
export interface TabBarProps {
	items: readonly TabBarItem[];
	/** The `href` of the open tab. */
	active: string;
	onSelect?: (href: string) => void;
	/** Floats over the page on iOS, which then scrolls behind it. Glass on Android always floats. */
	floating?: boolean;
	class?: string;
}
export declare const TabBar: Component<TabBarProps>;

/**
 * How these components look on Android. `native` is Material 3. `glass` is after iOS: translucent
 * surfaces that blur the page behind them, a centered title, round buttons that grow under the finger,
 * menus that grow out of their button and a tab bar that floats. Set it once, before the first page:
 *
 *   controls.style = 'glass';
 *
 * It changes `Button`, `NavigationBar`, `Menu` and `TabBar`. iOS and the website keep their own look.
 */
export declare const controls: {
	style: "native" | "glass";
	/** The color of the page as `#rrggbb`, which the bars fade into. Without it, white or black. */
	background?: string;
	/** The color of what is chosen or prominent, as `#rrggbb`. Without it, iOS's blue. */
	accent?: string;
};
