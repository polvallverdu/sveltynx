import type { Component, Snippet } from "svelte";
import type { TabItem } from "./components.js";
import type { Alignment, Modifiers } from "./swift-ui-modifiers.js";

/*
 * SwiftUI's own views, after Expo UI's `@expo/ui/swift-ui`: the same names, and props that mean the
 * same. A `<Host>` starts a SwiftUI tree. Everything inside it is one SwiftUI view hierarchy, which
 * SwiftUI lays out (with `HStack` and `VStack`, not flexbox) and draws together, so glass merges,
 * shadows are whole and a menu opens out of its button. Style the views with `modifiers`, from
 * `@sveltynx/kit/swift-ui/modifiers`.
 *
 * They exist only on iOS: on Android and on the website they throw. For one component on every
 * platform, copy in `Button`, `Switch` and the others with `sveltynx add`.
 */

export type { Modifier, Modifiers } from "./swift-ui-modifiers.js";

interface View {
	modifiers?: Modifiers;
}

export interface HostProps extends View {
	children?: Snippet;
	/** Light or dark. Without it, the app's: `theme.current` from `sveltynx/device`. */
	colorScheme?: "light" | "dark";
	/**
	 * The host is as high as SwiftUI wants wherever its style leaves the height open, and so for the
	 * width. In a column a child fills the width: `matchContents` makes the host as wide as its views.
	 */
	matchContents?: boolean | { horizontal?: boolean; vertical?: boolean };
	class?: string;
	style?: string;
	"aria-label"?: string;
}

export interface StackProps extends View {
	children?: Snippet;
	spacing?: number;
}
export interface HStackProps extends StackProps {
	alignment?: "top" | "center" | "bottom" | "firstTextBaseline" | "lastTextBaseline";
}
export interface VStackProps extends StackProps {
	alignment?: "leading" | "center" | "trailing";
}
export interface ZStackProps extends View {
	children?: Snippet;
	alignment?: Alignment;
}
export interface GroupProps extends View {
	children?: Snippet;
}
export interface GlassEffectContainerProps extends View {
	children?: Snippet;
	/** How near two glass shapes are before they merge. */
	spacing?: number;
}
export interface SpacerProps extends View {
	minLength?: number;
}

export interface TextProps extends View {
	/** The words, which can also be the children: `<Text>Hello</Text>`. */
	children?: Snippet;
	text?: string;
}
export interface ImageProps extends View {
	/** An SF Symbol. */
	systemName: string;
}
export interface LabelProps extends View {
	children?: Snippet;
	title?: string;
	systemImage?: string;
}

export interface ButtonProps extends View {
	/** SwiftUI views for the label, in place of `label` and `systemImage`. */
	children?: Snippet;
	label?: string;
	systemImage?: string;
	role?: "cancel" | "destructive";
	onPress?: () => void;
}
export interface ToggleProps extends View {
	children?: Snippet;
	label?: string;
	systemImage?: string;
	isOn?: boolean;
	onIsOnChange?: (isOn: boolean) => void;
}
export interface ProgressViewProps extends View {
	label?: string;
	/** Progress from zero to one. Omit for indeterminate progress. */
	value?: number;
}
export interface SliderProps extends View {
	value?: number;
	min?: number;
	max?: number;
	step?: number;
	onValueChange?: (value: number) => void;
}
export interface TextFieldProps extends View {
	text?: string;
	placeholder?: string;
	onTextChange?: (text: string) => void;
	/** The keyboard's return key. */
	onSubmit?: () => void;
}
export interface MenuProps extends View {
	/** The menu's items: `Button`s, `Toggle`s, `Divider`s and other `Menu`s. */
	children?: Snippet;
	/** The words of the button that opens it, or SwiftUI views for it. */
	label?: string | Snippet;
	systemImage?: string;
}

export interface TabBarItem extends TabItem {
	systemImage?: string;
	iconPath?: string | readonly string[];
}

export interface TabBarProps {
	class?: string;
	style?: string;
	floating?: boolean;
	items: readonly TabBarItem[];
	active?: string;
	onSelect?: (href: string) => void;
	backgroundColor?: string;
	borderColor?: string;
	selectedColor?: string;
	unselectedColor?: string;
}

export declare const available: boolean;
export declare const Host: Component<HostProps>;
export declare const HStack: Component<HStackProps>;
export declare const VStack: Component<VStackProps>;
export declare const ZStack: Component<ZStackProps>;
export declare const Group: Component<GroupProps>;
export declare const GlassEffectContainer: Component<GlassEffectContainerProps>;
export declare const Spacer: Component<SpacerProps>;
export declare const Divider: Component<View>;
export declare const Text: Component<TextProps>;
export declare const Image: Component<ImageProps>;
export declare const Label: Component<LabelProps>;
export declare const Button: Component<ButtonProps>;
export declare const Toggle: Component<ToggleProps, Record<string, never>, "isOn">;
export declare const ProgressView: Component<ProgressViewProps>;
export declare const Slider: Component<SliderProps, Record<string, never>, "value">;
export declare const TextField: Component<TextFieldProps, Record<string, never>, "text">;
export declare const Menu: Component<MenuProps>;
export declare const TabBar: Component<TabBarProps>;
