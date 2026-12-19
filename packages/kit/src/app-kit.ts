import type { Component, Snippet } from "svelte";

/*
 * AppKit's own controls and window chrome, for the macOS desktop app. The names are AppKit's, as
 * `@sveltynx/kit/swift-ui` keeps SwiftUI's. Controls are real AppKit views placed over the page, so
 * they keep the system's look, focus ring, keyboard behavior and VoiceOver. `Sidebar`, `Toolbar` and
 * `ToolbarTabs` take no room in the page: they describe the window's own sidebar and toolbar.
 *
 * They exist only in the macOS desktop app: elsewhere they throw. For one component on every
 * platform, use `@sveltynx/kit/ui`, which draws these on the Mac.
 */

/** Whether the window can draw AppKit's views: the macOS desktop app. */
export declare const available: boolean;
/** Whether this host draws the AppKit view of that name, such as `"Sidebar"`. */
export declare function hasAppKit(name: string): boolean;

interface Control {
	class?: string;
	style?: string;
	disabled?: boolean;
}

export interface ButtonProps extends Control {
	label: string;
	/** `push` is the rounded button, `prominent` takes the accent color, `borderless` has no bezel. */
	bezel?: "push" | "prominent" | "borderless";
	onPress?: () => void;
}

export interface TextFieldProps {
	value?: string;
	placeholder?: string;
	"aria-label"?: string;
	onChange?: (text: string) => void;
	/** Return was pressed. */
	onSubmit?: (text: string) => void;
	class?: string;
	style?: string;
}

export interface ToggleProps extends Control {
	value?: boolean;
	onChange?: (value: boolean) => void;
	/** The checkbox's title. For a switch, what VoiceOver says. */
	label?: string;
}

export interface Option {
	value: string;
	label?: string;
	/** An SF Symbol. */
	symbol?: string;
	disabled?: boolean;
}

export interface SegmentedControlProps extends Control {
	options: readonly Option[];
	value?: string;
	onChange?: (value: string) => void;
	/** What VoiceOver calls it. */
	label?: string;
}

export interface PopUpButtonProps extends Control {
	options: readonly Option[];
	value?: string;
	onChange?: (value: string) => void;
	/** A menu that keeps saying `label`, in place of choosing a value. */
	pullsDown?: boolean;
	/** The item chosen from a pull-down. */
	onSelect?: (value: string) => void;
	label?: string;
	/** An SF Symbol beside the pull-down's `label`. */
	symbol?: string;
}

export interface SliderProps extends Control {
	value?: number;
	onChange?: (value: number) => void;
	min?: number;
	max?: number;
	/** The distance between the values it stops at. 21 stops or fewer show tick marks. */
	step?: number;
	label?: string;
}

export interface ProgressIndicatorProps {
	/** From 0 to 1. Without it, it sweeps or spins. */
	value?: number;
	variant?: "bar" | "spinner";
	size?: "small" | "regular" | "large";
	label?: string;
	class?: string;
	style?: string;
}

export interface SidebarItem {
	id: string;
	label: string;
	/** An SF Symbol. */
	symbol?: string;
	/** Words at the trailing edge, such as a count. */
	badge?: string;
}
export interface SidebarSection {
	title: string;
	items: readonly SidebarItem[];
}
export interface SidebarProps {
	items: readonly (SidebarItem | SidebarSection)[];
	/** The `id` of the chosen item. */
	selected?: string;
	onSelect?: (id: string) => void;
}

export interface ToolbarItem {
	label: string;
	/** An SF Symbol. Without one, the toolbar shows `label`. */
	symbol?: string;
	onPress?: () => void;
	disabled?: boolean;
	/** Opens a menu of these in place of `onPress`. */
	menu?: readonly ToolbarItem[];
}
export interface ToolbarProps {
	/** The window's title, which the unified toolbar shows. */
	title?: string;
	subtitle?: string;
	/** Buttons on the trailing side. */
	items?: readonly ToolbarItem[];
}

export interface ToolbarTabsProps {
	items: readonly { id: string; label: string; symbol?: string }[];
	selected?: string;
	onSelect?: (id: string) => void;
}

export interface DatePickerProps extends Control {
	/** The moment, in milliseconds since 1970: what `Date.now()` gives. */
	value?: number;
	onChange?: (value: number) => void;
	mode?: "date" | "time" | "datetime";
	/** `stepper` is a field with arrows, `graphical` a calendar (and a clock with a time). */
	variant?: "stepper" | "field" | "graphical";
	min?: number;
	max?: number;
	label?: string;
}

export interface StepperProps extends Control {
	value?: number;
	onChange?: (value: number) => void;
	min?: number;
	max?: number;
	step?: number;
	label?: string;
	/** Shows the value beside the arrows. */
	showsValue?: boolean;
}

export interface ColorWellProps extends Control {
	/** `#rrggbb` or `#rrggbbaa`. It answers with `#rrggbbaa`. */
	value?: string;
	onChange?: (value: string) => void;
	variant?: "default" | "minimal" | "expanded";
	supportsOpacity?: boolean;
	label?: string;
}

export interface LevelIndicatorProps {
	value?: number;
	min?: number;
	max?: number;
	/** Past it the level turns yellow. */
	warning?: number;
	/** Past it the level turns red. */
	critical?: number;
	variant?: "continuous" | "discrete" | "relevancy" | "rating";
	label?: string;
	class?: string;
	style?: string;
}

export interface SecureTextFieldProps extends TextFieldProps {
	disabled?: boolean;
}

export interface LinkProps {
	label: string;
	/** Opened by the system when the link is clicked. */
	url?: string;
	onPress?: () => void;
	class?: string;
	style?: string;
}

export interface LabelProps {
	label: string;
	/** An SF Symbol. */
	symbol?: string;
	class?: string;
	style?: string;
}

export interface DisclosureProps extends Control {
	children?: Snippet;
	label: string;
	expanded?: boolean;
	onChange?: (expanded: boolean) => void;
}

export interface MenuItem {
	label?: string;
	/** An SF Symbol. */
	symbol?: string;
	onPress?: () => void;
	role?: "destructive";
	checked?: boolean;
	disabled?: boolean;
	/** A submenu of these. */
	menu?: readonly MenuItem[];
	/** A separator line in place of an item. */
	divider?: boolean;
}
export interface ContextMenuProps {
	children?: Snippet;
	items: readonly MenuItem[];
	class?: string;
	style?: string;
}

export interface TableRow {
	id: string;
	title: string;
	subtitle?: string;
	/** An SF Symbol. */
	symbol?: string;
}
export interface TableProps {
	items: readonly TableRow[];
	/** The `id` of the chosen row. */
	selected?: string;
	onSelect?: (id: string) => void;
	/** A row was double-clicked. */
	onOpen?: (id: string) => void;
	variant?: "inset" | "plain" | "fullWidth" | "bordered";
	alternatingRows?: boolean;
	label?: string;
	class?: string;
	style?: string;
}

export interface AlertAction {
	label: string;
	role?: "cancel" | "destructive";
	onPress?: () => void;
}
export interface AlertProps {
	presented?: boolean;
	title?: string;
	message?: string;
	/** The first that isn't `cancel` is the default button. Without any, it shows OK. */
	actions?: readonly AlertAction[];
	variant?: "warning" | "informational" | "critical";
	onDismiss?: () => void;
}

export interface SheetProps {
	children?: Snippet;
	presented?: boolean;
	onDismiss?: () => void;
	width?: number;
	class?: string;
	style?: string;
}

export interface PopoverProps {
	/** What it points at. */
	children?: Snippet;
	/** What it shows. */
	content?: Snippet;
	presented?: boolean;
	onDismiss?: () => void;
	width?: number;
	class?: string;
	style?: string;
}

export interface ContainerProps {
	children?: Snippet;
	class?: string;
	style?: string;
}
export interface SectionProps extends ContainerProps {
	title?: string;
	footer?: string;
}
export interface FormRowProps extends ContainerProps {
	label?: string;
	/** The section's last row, which has no line under it. */
	last?: boolean;
}

export declare const Button: Component<ButtonProps>;
export declare const TextField: Component<TextFieldProps, Record<string, never>, "value">;
export declare const Checkbox: Component<ToggleProps, Record<string, never>, "value">;
export declare const Switch: Component<ToggleProps, Record<string, never>, "value">;
export declare const SegmentedControl: Component<
	SegmentedControlProps,
	Record<string, never>,
	"value"
>;
export declare const PopUpButton: Component<PopUpButtonProps, Record<string, never>, "value">;
export declare const Slider: Component<SliderProps, Record<string, never>, "value">;
export declare const ProgressIndicator: Component<ProgressIndicatorProps>;
/** The window's sidebar. The page becomes the content beside it. */
export declare const Sidebar: Component<SidebarProps, Record<string, never>, "selected">;
/** The window's toolbar. */
export declare const Toolbar: Component<ToolbarProps>;
/** A segmented group of views in the middle of the toolbar, as SwiftUI's `TabView` on the Mac. */
export declare const ToolbarTabs: Component<ToolbarTabsProps, Record<string, never>, "selected">;

export declare const DatePicker: Component<DatePickerProps, Record<string, never>, "value">;
export declare const Stepper: Component<StepperProps, Record<string, never>, "value">;
export declare const ColorWell: Component<ColorWellProps, Record<string, never>, "value">;
export declare const LevelIndicator: Component<LevelIndicatorProps>;
export declare const Separator: Component<{ class?: string; style?: string }>;
export declare const SecureTextField: Component<
	SecureTextFieldProps,
	Record<string, never>,
	"value"
>;
export declare const Link: Component<LinkProps>;
export declare const Label: Component<LabelProps>;
export declare const Disclosure: Component<DisclosureProps, Record<string, never>, "expanded">;
/** The menu a secondary click opens over what is inside. */
export declare const ContextMenu: Component<ContextMenuProps>;
/** NSTableView of rows that scrolls by itself. */
export declare const Table: Component<TableProps, Record<string, never>, "selected">;
/** NSAlert, as a sheet on the window. */
export declare const Alert: Component<AlertProps, Record<string, never>, "presented">;
/** A sheet the page draws, so it holds any view. */
export declare const Sheet: Component<SheetProps, Record<string, never>, "presented">;
/** A transient popover the page draws under what it points at. */
export declare const Popover: Component<PopoverProps, Record<string, never>, "presented">;
/** A grouped form of `Section`s, as System Settings draws it. */
export declare const Form: Component<ContainerProps>;
export declare const Section: Component<SectionProps>;
export declare const FormRow: Component<FormRowProps>;
