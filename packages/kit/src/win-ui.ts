import type { Component, Snippet } from "svelte";

/*
 * WinUI 3's own controls, for the Windows desktop app, as `@sveltynx/kit/app-kit` is AppKit's on the
 * Mac. The names are WinUI's. Each control is a real WinUI 3 control in a XAML island placed over the
 * page, so it keeps Fluent's look, focus visuals, keyboard behavior and Narrator. They need the
 * Windows App Runtime 1.8 (`winget install Microsoft.WindowsAppRuntime.1.8`).
 *
 * They exist only in the Windows desktop app: elsewhere they throw. For one component on every
 * platform, use `@sveltynx/kit/ui`, which draws these on Windows.
 */

/** Whether the window can draw WinUI's controls: the Windows desktop app with the runtime. */
export declare const available: boolean;
/** Whether this host draws the WinUI control of that name, such as `"ComboBox"`. */
export declare function hasWinUI(name: string): boolean;
/** The Fluent colors to draw the page with beside WinUI's controls. */
export declare function fluentColors(): Record<string, string>;

interface Control {
	class?: string;
	style?: string;
	disabled?: boolean;
	/** What Narrator says. */
	label?: string;
}

export interface ButtonProps extends Control {
	label: string;
	/** `default`, `accent` (the accent color) or `subtle` (no fill until hovered). */
	variant?: "default" | "accent" | "subtle";
	onPress?: () => void;
}

export interface TextBoxProps {
	value?: string;
	placeholder?: string;
	"aria-label"?: string;
	disabled?: boolean;
	onChange?: (text: string) => void;
	/** Enter was pressed. */
	onSubmit?: (text: string) => void;
	class?: string;
	style?: string;
}

export interface ToggleProps extends Control {
	value?: boolean;
	onChange?: (value: boolean) => void;
}

export interface Option {
	value: string;
	label?: string;
	disabled?: boolean;
}

export interface ChoiceProps extends Control {
	options: readonly Option[];
	value?: string;
	onChange?: (value: string) => void;
}

export interface ComboBoxProps extends ChoiceProps {
	placeholder?: string;
}

export interface MenuItem {
	label?: string;
	onPress?: () => void;
	role?: "destructive";
	checked?: boolean;
	disabled?: boolean;
	/** A submenu of these. */
	menu?: readonly MenuItem[];
	/** A separator line in place of an item. */
	divider?: boolean;
}

export interface DropDownButtonProps extends Control {
	label: string;
	items: readonly MenuItem[];
}

export interface SliderProps extends Control {
	value?: number;
	onChange?: (value: number) => void;
	min?: number;
	max?: number;
	/** 0 is continuous. */
	step?: number;
}

export interface ProgressProps {
	/** From 0 to 1. Without one it is indeterminate. */
	value?: number;
	label?: string;
	class?: string;
	style?: string;
}

export interface ProgressRingProps extends ProgressProps {
	size?: number;
}

export interface DatePickerProps extends Control {
	/** Milliseconds since 1970, as `Date.now()` gives. */
	value?: number;
	onChange?: (value: number) => void;
	mode?: "date" | "time" | "datetime";
	/** `picker` is DatePicker and TimePicker, `calendar` a CalendarView. */
	variant?: "picker" | "calendar";
	min?: number;
	max?: number;
}

export interface NumberBoxProps extends Control {
	value?: number;
	onChange?: (value: number) => void;
	min?: number;
	max?: number;
	step?: number;
}

export interface ColorPickerProps extends Control {
	/** `#rrggbb` or `#rrggbbaa`. It answers with `#rrggbbaa`. */
	value?: string;
	onChange?: (value: string) => void;
	supportsOpacity?: boolean;
}

export interface SeparatorProps {
	orientation?: "horizontal" | "vertical";
	class?: string;
	style?: string;
}

export interface HyperlinkButtonProps {
	label: string;
	/** An http(s) or mailto link the system opens. */
	url?: string;
	onPress?: () => void;
	class?: string;
	style?: string;
}

export interface ExpanderProps {
	label: string;
	expanded?: boolean;
	onChange?: (expanded: boolean) => void;
	disabled?: boolean;
	children?: Snippet;
	class?: string;
	style?: string;
}

export interface ContextMenuProps {
	items: readonly MenuItem[];
	children?: Snippet;
	class?: string;
	style?: string;
}

export interface ListViewItem {
	id: string;
	title: string;
	subtitle?: string;
}

export interface ListViewProps {
	items: readonly ListViewItem[];
	selected?: string;
	onSelect?: (id: string) => void;
	/** Double click or Enter. */
	onOpen?: (id: string) => void;
	label?: string;
	class?: string;
	style?: string;
}

export interface DialogAction {
	label: string;
	role?: "cancel" | "destructive";
	onPress?: () => void;
}

export interface ContentDialogProps {
	presented?: boolean;
	title?: string;
	message?: string;
	actions?: readonly DialogAction[];
	onDismiss?: () => void;
}

export interface FlyoutProps {
	presented?: boolean;
	onDismiss?: () => void;
	width?: number;
	/** What it points at. */
	children?: Snippet;
	/** What it shows. */
	content?: Snippet;
	class?: string;
	style?: string;
}

export interface NavigationItem {
	id: string;
	label: string;
	/** A Segoe Fluent Icons character, such as "\uE713" for Settings. */
	glyph?: string;
}
export interface NavigationSection {
	title: string;
	items: readonly NavigationItem[];
}
export interface NavigationViewProps {
	items: readonly (NavigationItem | NavigationSection)[];
	/** At the foot of the pane. */
	actions?: readonly (Omit<NavigationItem, "id"> & { id?: string; onPress?: () => void })[];
	selected?: string;
	onSelect?: (id: string) => void;
	/** What the title bar says. */
	title?: string;
}

type Bound<P extends Record<string, any>, K extends keyof P & string> = Component<
	P,
	Record<string, never>,
	K
>;

export declare const Button: Component<ButtonProps>;
export declare const TextBox: Bound<TextBoxProps, "value">;
export declare const PasswordBox: Bound<TextBoxProps, "value">;
export declare const CheckBox: Bound<ToggleProps, "value">;
export declare const ToggleSwitch: Bound<ToggleProps, "value">;
export declare const ComboBox: Bound<ComboBoxProps, "value">;
export declare const DropDownButton: Component<DropDownButtonProps>;
export declare const SelectorBar: Bound<ChoiceProps, "value">;
export declare const Slider: Bound<SliderProps, "value">;
export declare const ProgressBar: Component<ProgressProps>;
export declare const ProgressRing: Component<ProgressRingProps>;
export declare const DatePicker: Bound<DatePickerProps, "value">;
/** The window's NavigationView pane and title bar. It takes no room in the page. */
export declare const NavigationView: Bound<NavigationViewProps, "selected">;
export declare const NumberBox: Bound<NumberBoxProps, "value">;
export declare const ColorPicker: Bound<ColorPickerProps, "value">;
export declare const Separator: Component<SeparatorProps>;
export declare const HyperlinkButton: Component<HyperlinkButtonProps>;
export declare const Expander: Bound<ExpanderProps, "expanded">;
export declare const ContextMenu: Component<ContextMenuProps>;
export declare const ListView: Bound<ListViewProps, "selected">;
export declare const ContentDialog: Bound<ContentDialogProps, "presented">;
export declare const Flyout: Bound<FlyoutProps, "presented">;
