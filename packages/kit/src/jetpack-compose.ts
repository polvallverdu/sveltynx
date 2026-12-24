import type { Component, Snippet } from "svelte";
import type { IconPath } from "./components.js";
import type { Color, Modifiers, Shape } from "./jetpack-compose-modifiers.js";

/*
 * Jetpack Compose's own Material 3 views, after Expo UI's `@expo/ui/jetpack-compose`: the same names,
 * and props that mean the same. A `<Host>` starts a Compose tree. Everything inside it is one tree,
 * which Compose lays out (with `Row`, `Column` and `Box`, not flexbox) and draws, with Material's own
 * shapes, ripples, shadows and motion. Style the views with `modifiers`, from
 * `@sveltynx/kit/jetpack-compose/modifiers`. A view outside a `<Host>` makes its own.
 *
 * The colors are the phone's (Material You) or come from a `seedColor`, on the `Host` or on a
 * `MaterialTheme` around it.
 *
 * They exist only on Android: on iOS and on the website they throw. For one component on every
 * platform, use `@sveltynx/kit/ui`.
 */

export type { Color, Modifier, Modifiers, Shape } from "./jetpack-compose-modifiers.js";

interface View {
	modifiers?: Modifiers;
	/** Its place in a parent that has several, such as the ends of a `ListItem`. */
	placement?: "leading" | "trailing";
}

/** One of Material's icons by `name`, or one of your own: a path on a 24 by 24 grid. */
export interface IconSource {
	name?: IconName;
	/** One path or several, drawn as lines 2 wide. */
	path?: IconPath;
	/** Fills the paths in, where they are outlines of shapes. */
	filled?: boolean;
}

export type IconName =
	| "accountCircle"
	| "add"
	| "arrowBack"
	| "arrowForward"
	| "check"
	| "close"
	| "delete"
	| "edit"
	| "favorite"
	| "home"
	| "info"
	| "keyboardArrowDown"
	| "keyboardArrowUp"
	| "list"
	| "lock"
	| "menu"
	| "moreVert"
	| "notifications"
	| "person"
	| "refresh"
	| "search"
	| "send"
	| "settings"
	| "share"
	| "star"
	| "warning";

export interface HostProps extends View {
	children?: Snippet;
	/** Light or dark. Without it, the app's: `theme.current` from `sveltynx/device`. */
	colorScheme?: "light" | "dark";
	/** One color that Material makes all the others from. Without it, the phone's own colors. */
	seedColor?: string;
	/** Colors of your own for some of Material's roles, such as `{ primary: '#0b57d0' }`. */
	colorOverrides?: Partial<Record<Exclude<Color, "transparent">, string>>;
	/**
	 * The host is as high as Compose wants wherever its style leaves the height open, and so for the
	 * width. In a column a child fills the width: `matchContents` makes the host as wide as its views.
	 */
	matchContents?: boolean | { horizontal?: boolean; vertical?: boolean };
	class?: string;
	style?: string;
	"aria-label"?: string;
}

type Arrangement<Edge extends string> =
	Edge | "center" | "spaceBetween" | "spaceAround" | "spaceEvenly" | { spacedBy: number };

export interface RowProps extends View {
	children?: Snippet;
	horizontalArrangement?: Arrangement<"start" | "end">;
	verticalAlignment?: "top" | "center" | "bottom";
}
export interface ColumnProps extends View {
	children?: Snippet;
	verticalArrangement?: Arrangement<"top" | "bottom">;
	horizontalAlignment?: "start" | "center" | "end";
}
export interface BoxProps extends View {
	children?: Snippet;
	contentAlignment?:
		| "topStart"
		| "topCenter"
		| "topEnd"
		| "centerStart"
		| "center"
		| "centerEnd"
		| "bottomStart"
		| "bottomCenter"
		| "bottomEnd";
}
export interface ContainerProps extends View {
	children?: Snippet;
}
export interface SurfaceProps extends ContainerProps {
	color?: Color;
	shape?: Shape;
	tonalElevation?: number;
	shadowElevation?: number;
}

export interface TextProps extends View {
	/** The words. */
	children?: Snippet;
	/** One of Material's type styles. Without it, `bodyLarge`, or what the view around it sets. */
	style?: `${"display" | "headline" | "title" | "body" | "label"}${"Large" | "Medium" | "Small"}`;
	color?: Color;
	fontSize?: number;
	fontWeight?: "normal" | "medium" | "semibold" | "bold" | number;
	letterSpacing?: number;
	lineHeight?: number;
	textAlign?: "start" | "center" | "end";
	maxLines?: number;
}

export interface IconProps extends View, IconSource {
	size?: number;
	tint?: Color;
	contentDescription?: string;
}

export interface ButtonProps extends View {
	/** What is in it: `Text`, an `Icon`, or just words. */
	children?: Snippet;
	label?: string;
	onClick?: () => void;
	enabled?: boolean;
	shape?: Shape;
}
export interface FilledButtonProps extends ButtonProps {
	colors?: { containerColor?: Color; contentColor?: Color };
}
export interface IconButtonProps extends View, IconSource {
	children?: Snippet;
	variant?: "standard" | "filled" | "tonal" | "outlined";
	onClick?: () => void;
	enabled?: boolean;
	contentDescription?: string;
}
export interface FloatingActionButtonProps extends View, IconSource {
	children?: Snippet;
	onClick?: () => void;
	contentDescription?: string;
}

export interface ToggleProps extends View {
	checked?: boolean;
	onCheckedChange?: (checked: boolean) => void;
	enabled?: boolean;
	/** Words beside it. The whole row is then the control. */
	label?: string;
}

export interface SliderProps extends View {
	value?: number;
	onValueChange?: (value: number) => void;
	/** When the finger lets go. */
	onValueChangeFinished?: (value: number) => void;
	min?: number;
	max?: number;
	/** How many stops there are between the ends. */
	steps?: number;
	enabled?: boolean;
}

export interface ProgressProps extends View {
	/** From 0 to 1. Without it, it runs until it is taken away. */
	progress?: number;
	color?: Color;
	trackColor?: Color;
}
export interface CircularProgressProps extends ProgressProps {
	size?: number;
	strokeWidth?: number;
}

export interface TextFieldProps extends View {
	value?: string;
	onValueChange?: (value: string) => void;
	/** The keyboard's Done key. */
	onSubmit?: (value: string) => void;
	label?: string;
	placeholder?: string;
	leadingIcon?: IconSource;
	enabled?: boolean;
	/** Several lines when false. */
	singleLine?: boolean;
	/** Hides what is typed. */
	secure?: boolean;
	keyboardType?: "text" | "number" | "decimal" | "email" | "phone" | "uri" | "password";
}

export interface SearchBarProps extends View {
	value?: string;
	onValueChange?: (value: string) => void;
	/** The keyboard's search key. */
	onSubmit?: (value: string) => void;
	placeholder?: string;
	containerColor?: Color;
	/** What a screen reader says of the button that clears it. */
	clearLabel?: string;
}

export interface MenuItem extends IconSource {
	label: string;
	onClick?: () => void;
	disabled?: boolean;
	destructive?: boolean;
}
export interface DropdownMenuProps extends View {
	/** What opens it: a button among them does when it is pressed. */
	children?: Snippet;
	items: readonly MenuItem[];
}

export interface NavigationBarItem extends IconSource {
	label?: string;
	disabled?: boolean;
}
export interface NavigationBarProps extends View {
	items: readonly NavigationBarItem[];
	/** The index of the tab that is on. */
	selected?: number;
	onSelect?: (index: number) => void;
	containerColor?: Color;
}

export interface TopAppBarItem extends IconSource {
	/** What it says, or what a screen reader says when it shows an icon. */
	label?: string;
	onClick?: () => void;
	/** Opens a menu of these in place of `onClick`. */
	menu?: readonly TopAppBarItem[];
	disabled?: boolean;
	destructive?: boolean;
}
export interface TopAppBarProps extends View {
	title?: string;
	/** Material's large bar, with the title on a line of its own. */
	large?: boolean;
	/** Shows the back arrow. */
	onBack?: () => void;
	/** The buttons on the right. */
	items?: readonly TopAppBarItem[];
	/** Buttons on the left, after the back arrow. */
	leadingItems?: readonly TopAppBarItem[];
	/** Without it the page shows through. */
	containerColor?: Color;
	/** Only the buttons show, each on a surface of its own, for a bar over a map or a photo. */
	transparent?: boolean;
}

/** Whether this platform has Jetpack Compose: only Android does. */
export declare const available: boolean;
export declare const Host: Component<HostProps>;
export declare const Row: Component<RowProps>;
export declare const Column: Component<ColumnProps>;
export declare const Box: Component<BoxProps>;
/** Give it a size or a `weight` with `modifiers`. */
export declare const Spacer: Component<View>;
export declare const HorizontalDivider: Component<View>;
export declare const VerticalDivider: Component<View>;
export declare const Surface: Component<SurfaceProps>;
export declare const Card: Component<ContainerProps>;
export declare const ElevatedCard: Component<ContainerProps>;
export declare const OutlinedCard: Component<ContainerProps>;
export declare const Text: Component<TextProps>;
export declare const Icon: Component<IconProps>;
export declare const Button: Component<FilledButtonProps>;
export declare const FilledTonalButton: Component<ButtonProps>;
export declare const OutlinedButton: Component<ButtonProps>;
export declare const ElevatedButton: Component<ButtonProps>;
export declare const TextButton: Component<ButtonProps>;
export declare const IconButton: Component<IconButtonProps>;
export declare const FloatingActionButton: Component<FloatingActionButtonProps>;
export declare const Switch: Component<ToggleProps, Record<string, never>, "checked">;
export declare const Checkbox: Component<ToggleProps, Record<string, never>, "checked">;
export declare const Slider: Component<SliderProps, Record<string, never>, "value">;
export declare const LinearProgressIndicator: Component<ProgressProps>;
export declare const CircularProgressIndicator: Component<CircularProgressProps>;
export declare const TextField: Component<TextFieldProps, Record<string, never>, "value">;
export declare const OutlinedTextField: Component<TextFieldProps, Record<string, never>, "value">;
/** Material's search bar: a pill with the search icon, and a button that clears it. */
export declare const SearchBar: Component<SearchBarProps, Record<string, never>, "value">;
export declare const DropdownMenu: Component<DropdownMenuProps>;
/** The bar of tabs at the bottom. The page keeps it clear of the system's bar: `var(--safe-bottom)`. */
export declare const NavigationBar: Component<
	NavigationBarProps,
	Record<string, never>,
	"selected"
>;
/** The tabs at the side of a wide window, from its start to its end. It takes what `NavigationBar` does. */
export declare const NavigationRail: Component<
	NavigationBarProps,
	Record<string, never>,
	"selected"
>;
/** The bar at the top. The page keeps it clear of the status bar: `var(--safe-top)`. */
export declare const TopAppBar: Component<TopAppBarProps>;

/** Material 3's color roles, by their names in Jetpack Compose, each as `#rrggbbaa`. */
export interface MaterialColors {
	primary: string;
	onPrimary: string;
	primaryContainer: string;
	onPrimaryContainer: string;
	inversePrimary: string;
	secondary: string;
	onSecondary: string;
	secondaryContainer: string;
	onSecondaryContainer: string;
	tertiary: string;
	onTertiary: string;
	tertiaryContainer: string;
	onTertiaryContainer: string;
	error: string;
	onError: string;
	errorContainer: string;
	onErrorContainer: string;
	background: string;
	onBackground: string;
	surface: string;
	onSurface: string;
	surfaceVariant: string;
	onSurfaceVariant: string;
	surfaceDim: string;
	surfaceBright: string;
	surfaceContainerLowest: string;
	surfaceContainerLow: string;
	surfaceContainer: string;
	surfaceContainerHigh: string;
	surfaceContainerHighest: string;
	inverseSurface: string;
	inverseOnSurface: string;
	outline: string;
	outlineVariant: string;
	scrim: string;
}

export interface MaterialColorOptions {
	/** Light or dark. Without it, the app's: `theme.current` from `sveltynx/device`. */
	colorScheme?: "light" | "dark";
	/** One color that Material makes all the others from. Without it, the phone's. */
	seedColor?: string;
}

/**
 * Every color role, made on the phone: from `seedColor`, or from the wallpaper (Material You) on
 * Android 12 and later, or Material's own purple before. It works outside components too.
 */
export declare function getMaterialColors(options?: MaterialColorOptions): MaterialColors;

/**
 * The colors of the nearest `MaterialTheme` with its `colorOverrides`, or the phone's, as in Expo UI.
 * Call it while a component starts. `.current` changes with light and dark, and with what `options`
 * returns when it is a function: `useMaterialColors(() => ({ seedColor }))`.
 */
export declare function useMaterialColors(
	options?:
		| (MaterialColorOptions & { colorOverrides?: Partial<MaterialColors> })
		| (() => MaterialColorOptions & { colorOverrides?: Partial<MaterialColors> }),
): { readonly current: MaterialColors };

/** Whether the phone gives colors from its wallpaper: Android 12 and later. */
export declare function isDynamicColorAvailable(): boolean;

export interface MaterialThemeProps {
	/**
	 * One color that Material makes all the others from. Without it the colors come from the phone's
	 * wallpaper (Material You), on Android 12 and later, and are Material's own purple before.
	 */
	seedColor?: string;
	/** Light or dark. Without it, the app's: `theme.current` from `sveltynx/device`. */
	colorScheme?: "light" | "dark";
	/** Colors that replace the roles Material made. */
	colorOverrides?: Partial<MaterialColors>;
	children: Snippet;
}

/**
 * The colors of Material, for every `Host` inside it. A `Host` outside one uses the
 * phone's colors, light or dark as the app is, or its own `seedColor`.
 */
export declare const MaterialTheme: Component<MaterialThemeProps>;

/*
 * More of Material 3. A dialog or a sheet is a window of its own over the page: it shows while
 * `visible` is true, which binds, and is false again once it is dismissed.
 */

interface Shown extends View {
	children?: Snippet;
	visible?: boolean;
	/** A tap outside it, or the back button. */
	onDismissRequest?: () => void;
}

export interface AlertDialogProps extends Shown, IconSource {
	title?: string;
	/** What it says, where it has no children. */
	text?: string;
	confirmButtonText?: string;
	dismissButtonText?: string;
	onConfirm?: () => void;
	onDismiss?: () => void;
}
export interface ModalBottomSheetProps extends Shown {
	/** Opens at its full height, without stopping half way. */
	skipPartiallyExpanded?: boolean;
}

export interface ChipProps extends View, IconSource {
	children?: Snippet;
	label?: string;
	onClick?: () => void;
	enabled?: boolean;
}
export interface SelectableChipProps extends ChipProps {
	selected?: boolean;
}
export interface InputChipProps extends SelectableChipProps {
	/** Gives the chip a cross, which calls this. */
	onDismiss?: () => void;
}

export interface RadioButtonProps extends View {
	selected?: boolean;
	onClick?: () => void;
	enabled?: boolean;
	/** Words beside it. The whole row is then the control. */
	label?: string;
}

export interface SegmentedButtonRowProps extends View {
	/** Its `SegmentedButton`s. */
	children?: Snippet;
}
export interface SegmentedButtonProps {
	children?: Snippet;
	label?: string;
	selected?: boolean;
	onClick?: () => void;
	enabled?: boolean;
}

export interface ListItemProps extends View, IconSource {
	/** Views for its ends: give each `placement="leading"` or `placement="trailing"`. */
	children?: Snippet;
	headline: string;
	overline?: string;
	supporting?: string;
	/** Words at its end, where no child has `placement="trailing"`. */
	trailing?: string;
	onClick?: () => void;
	enabled?: boolean;
}

export interface BadgeProps extends View {
	children?: Snippet;
	/** A number or a word. Without it, a dot. */
	label?: string;
}
export interface BadgedBoxProps extends View {
	/** What the badge sits on, such as an `Icon`. */
	children?: Snippet;
	badge?: string;
	visible?: boolean;
}

export interface FlowRowProps extends View {
	children?: Snippet;
	horizontalArrangement?: Arrangement<"start" | "end">;
	verticalArrangement?: Arrangement<"top" | "bottom">;
}
export interface LazyColumnProps extends View {
	children?: Snippet;
	verticalArrangement?: Arrangement<"top" | "bottom">;
	horizontalAlignment?: "start" | "center" | "end";
}
export interface LazyRowProps extends View {
	children?: Snippet;
	horizontalArrangement?: Arrangement<"start" | "end">;
	verticalAlignment?: "top" | "center" | "bottom";
}

export interface HorizontalPagerProps extends View {
	/** Each child is a page. */
	children?: Snippet;
	currentPage?: number;
	onPageChange?: (page: number) => void;
}
export interface CarouselProps extends View {
	/** Each child is an item. */
	children?: Snippet;
	preferredItemWidth?: number;
	itemSpacing?: number;
}

export interface SnackbarProps extends View {
	children?: Snippet;
	message?: string;
	actionLabel?: string;
	onAction?: () => void;
}
export interface TooltipProps extends View {
	/** What a long press on shows the tooltip for. */
	children?: Snippet;
	text: string;
}

export interface DropdownOption {
	value: string;
	label?: string;
}
export interface ExposedDropdownMenuBoxProps extends View {
	options: readonly DropdownOption[];
	value?: string;
	onValueChange?: (value: string) => void;
	label?: string;
	enabled?: boolean;
}

export interface DatePickerProps extends View {
	/** The day, as milliseconds since 1970 at midnight UTC. */
	value?: number;
	onValueChange?: (value: number) => void;
	/** A calendar to tap, or a field to type in. */
	variant?: "picker" | "input";
	showModeToggle?: boolean;
}
export interface DatePickerDialogProps extends Omit<Shown, "children"> {
	value?: number;
	onValueChange?: (value: number) => void;
	confirmButtonText?: string;
	dismissButtonText?: string;
}
export interface TimePickerProps extends View {
	hour?: number;
	minute?: number;
	onValueChange?: (time: { hour: number; minute: number }) => void;
	is24Hour?: boolean;
	/** A clock face to turn, or fields to type in. */
	variant?: "picker" | "input";
}

export interface PullToRefreshBoxProps extends View {
	/** What scrolls, such as a `LazyColumn`. */
	children?: Snippet;
	isRefreshing: boolean;
	onRefresh?: () => void;
}
export interface ExtendedFloatingActionButtonProps extends FloatingActionButtonProps {
	label?: string;
	/** Shows the label beside the icon. */
	expanded?: boolean;
}

export declare const AlertDialog: Component<AlertDialogProps, Record<string, never>, "visible">;
export declare const BasicAlertDialog: Component<Shown, Record<string, never>, "visible">;
export declare const ModalBottomSheet: Component<
	ModalBottomSheetProps,
	Record<string, never>,
	"visible"
>;
export declare const AssistChip: Component<ChipProps>;
export declare const SuggestionChip: Component<ChipProps>;
export declare const FilterChip: Component<SelectableChipProps>;
export declare const InputChip: Component<InputChipProps>;
export declare const RadioButton: Component<RadioButtonProps>;
export declare const SingleChoiceSegmentedButtonRow: Component<SegmentedButtonRowProps>;
export declare const MultiChoiceSegmentedButtonRow: Component<SegmentedButtonRowProps>;
export declare const SegmentedButton: Component<SegmentedButtonProps>;
export declare const ListItem: Component<ListItemProps>;
export declare const Badge: Component<BadgeProps>;
export declare const BadgedBox: Component<BadgedBoxProps>;
export declare const FlowRow: Component<FlowRowProps>;
export declare const LazyColumn: Component<LazyColumnProps>;
export declare const LazyRow: Component<LazyRowProps>;
export declare const HorizontalPager: Component<
	HorizontalPagerProps,
	Record<string, never>,
	"currentPage"
>;
export declare const Carousel: Component<CarouselProps>;
export declare const Snackbar: Component<SnackbarProps>;
export declare const Tooltip: Component<TooltipProps>;
export declare const ExposedDropdownMenuBox: Component<
	ExposedDropdownMenuBoxProps,
	Record<string, never>,
	"value"
>;
export declare const DatePicker: Component<DatePickerProps, Record<string, never>, "value">;
export declare const DatePickerDialog: Component<
	DatePickerDialogProps,
	Record<string, never>,
	"visible" | "value"
>;
export declare const TimePicker: Component<
	TimePickerProps,
	Record<string, never>,
	"hour" | "minute"
>;
export declare const PullToRefreshBox: Component<PullToRefreshBoxProps>;
export declare const SmallFloatingActionButton: Component<FloatingActionButtonProps>;
export declare const LargeFloatingActionButton: Component<FloatingActionButtonProps>;
export declare const ExtendedFloatingActionButton: Component<ExtendedFloatingActionButtonProps>;
