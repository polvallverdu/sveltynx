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

/*
 * More of SwiftUI. An alert, a dialog, a sheet or a popover shows while `isPresented` is true, which
 * binds, and is false again once the user closes it. A `List`, a `Form` or a `ScrollView` scrolls, so
 * it has no height of its own: give its `Host` one.
 */

export interface ContainerProps extends View {
	children?: Snippet;
}
export interface ListProps extends ContainerProps {
	listStyle?: "automatic" | "plain" | "inset" | "grouped" | "insetGrouped" | "sidebar";
}
export interface SectionProps extends ContainerProps {
	title?: string;
	footer?: string;
}
export interface ScrollViewProps extends ContainerProps {
	axes?: "vertical" | "horizontal";
	showsIndicators?: boolean;
}
export interface LazyVStackProps extends StackProps {
	alignment?: "leading" | "center" | "trailing";
}
export interface LazyHStackProps extends StackProps {
	alignment?: "top" | "center" | "bottom";
}
export interface DisclosureGroupProps extends ContainerProps {
	label: string;
	isExpanded?: boolean;
	onIsExpandedChange?: (isExpanded: boolean) => void;
}
export interface LinkProps extends ContainerProps {
	/** Where it goes: a URL that the phone opens. */
	destination: string;
	label?: string;
}

export interface PickerOption {
	value: string;
	label?: string;
	systemImage?: string;
}
export interface PickerProps extends View {
	options: readonly PickerOption[];
	selection?: string;
	onSelectionChange?: (selection: string) => void;
	label?: string;
	pickerStyle?: "automatic" | "menu" | "segmented" | "wheel" | "inline";
}
export interface DatePickerProps extends View {
	/** The moment, as milliseconds since 1970: what `Date.now()` counts. */
	value?: number;
	onValueChange?: (value: number) => void;
	label?: string;
	displayedComponents?: "date" | "hourAndMinute" | "dateAndTime";
	datePickerStyle?: "automatic" | "compact" | "graphical" | "wheel";
}
export interface ColorPickerProps extends View {
	/** A color as `#rrggbb` or `#rrggbbaa`. It answers with `#rrggbbaa`. */
	selection?: string;
	onSelectionChange?: (selection: string) => void;
	label?: string;
	supportsOpacity?: boolean;
}
export interface StepperProps extends View {
	value?: number;
	onValueChange?: (value: number) => void;
	label?: string;
	min?: number;
	max?: number;
	step?: number;
}
export interface GaugeProps extends View {
	value: number;
	min?: number;
	max?: number;
	label?: string;
	currentValueLabel?: string;
	gaugeStyle?: "automatic" | "circular" | "circularCapacity" | "linear" | "linearCapacity";
}

interface Presented extends View {
	isPresented?: boolean;
	/** The user closed it. */
	onDismiss?: () => void;
}
export interface AlertAction {
	label: string;
	role?: "cancel" | "destructive";
	onPress?: () => void;
}
export interface AlertProps extends Presented {
	/** What it is attached to, if anything. */
	children?: Snippet;
	title?: string;
	message?: string;
	actions?: readonly AlertAction[];
}
export interface BottomSheetProps extends Presented {
	/** What the sheet shows. */
	children?: Snippet;
	/** Where it rests: `medium`, `large`, a part of the screen up to 1, or a height in points. */
	detents?: readonly ("medium" | "large" | number)[];
	showDragIndicator?: boolean;
}
export interface PopoverProps extends Presented {
	/** What it points at. */
	children?: Snippet;
	/** What it shows. */
	content?: Snippet;
}
export interface ContextMenuProps extends View {
	/** What a long press opens the menu of. */
	children?: Snippet;
	/** Its items: `Button`s, `Toggle`s and `Divider`s. */
	menu?: Snippet;
}
export interface SwipeActionsProps extends View {
	/** A row of a `List`. */
	children?: Snippet;
	/** The `Button`s a swipe uncovers. */
	actions?: Snippet;
	edge?: "leading" | "trailing";
	allowsFullSwipe?: boolean;
}

export declare const Form: Component<ContainerProps>;
export declare const List: Component<ListProps>;
export declare const Section: Component<SectionProps>;
export declare const ScrollView: Component<ScrollViewProps>;
export declare const LazyVStack: Component<LazyVStackProps>;
export declare const LazyHStack: Component<LazyHStackProps>;
export declare const ControlGroup: Component<ContainerProps>;
export declare const DisclosureGroup: Component<
	DisclosureGroupProps,
	Record<string, never>,
	"isExpanded"
>;
export declare const Link: Component<LinkProps>;
export declare const Picker: Component<PickerProps, Record<string, never>, "selection">;
export declare const DatePicker: Component<DatePickerProps, Record<string, never>, "value">;
export declare const ColorPicker: Component<ColorPickerProps, Record<string, never>, "selection">;
export declare const SecureField: Component<TextFieldProps, Record<string, never>, "text">;
export declare const Stepper: Component<StepperProps, Record<string, never>, "value">;
export declare const Gauge: Component<GaugeProps>;
export declare const Alert: Component<AlertProps, Record<string, never>, "isPresented">;
export declare const ConfirmationDialog: Component<
	AlertProps,
	Record<string, never>,
	"isPresented"
>;
export declare const BottomSheet: Component<BottomSheetProps, Record<string, never>, "isPresented">;
export declare const Popover: Component<PopoverProps, Record<string, never>, "isPresented">;
export declare const ContextMenu: Component<ContextMenuProps>;
export declare const SwipeActions: Component<SwipeActionsProps>;
