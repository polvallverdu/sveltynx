import type { Component, Snippet } from "svelte";

/*
 * Material 3's own controls, as Android draws them. They follow Expo UI's `@expo/ui/jetpack-compose`:
 * the same names, and props that mean the same. They exist only on Android: on iOS and on the website
 * they throw. For one component on every platform, copy in `Button`, `Switch` and the others with
 * `sveltynx add`, which use these on Android.
 */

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
 * The colors of the Material controls inside it, as `Host` gives them in Expo UI. Controls outside one
 * use the phone's colors, light or dark as the app is.
 */
export declare const MaterialTheme: Component<MaterialThemeProps>;

export interface ButtonColors {
	containerColor?: string;
	contentColor?: string;
	disabledContainerColor?: string;
	disabledContentColor?: string;
}

export interface ButtonProps {
	/** What is in it, as in Jetpack Compose: a `Text`, an `Icon`, or both. */
	children?: Snippet;
	/** A shorter way to write a button that has only text. */
	label?: string;
	/**
	 * An icon before the text, as `Icon` takes it: a path on a 24 by 24 grid. Material draws it 18
	 * pixels, in the text's color, and narrows the padding on its side.
	 */
	leadingIcon?: string | string[];
	/** An icon after the text, as `leadingIcon`. */
	trailingIcon?: string | string[];
	/**
	 * How high Material draws it, in pixels: 40 by default. A finger can hit it at least 48 pixels high,
	 * as in Jetpack Compose, so a 40-pixel button takes 48 on the page.
	 */
	height?: number;
	onClick?: () => void;
	/** `false` dims it and stops taps. */
	enabled?: boolean;
	colors?: ButtonColors;
	/** The outline of an `OutlinedButton`. Jetpack Compose takes it as `border`. */
	borderColor?: string;
	/** The corners' radius, in pixels. Without it the button is a pill, as Material's are. */
	radius?: number;
	/** What a screen reader says, if not the text inside. */
	"aria-label"?: string;
	/** Its classes, for its width or its margins. Set its height with `height`. */
	class?: string;
	/** Styles after Material's own, such as `width: 100%`. */
	style?: string;
}

/** The main action: filled with `primary`. */
export declare const Button: Component<ButtonProps>;
/** A quieter action: filled with `secondaryContainer`. */
export declare const FilledTonalButton: Component<ButtonProps>;
/** An outline around the text. */
export declare const OutlinedButton: Component<ButtonProps>;
/** Only the text. */
export declare const TextButton: Component<ButtonProps>;

export interface SwitchColors {
	checkedThumbColor?: string;
	checkedTrackColor?: string;
	uncheckedThumbColor?: string;
	uncheckedTrackColor?: string;
	uncheckedBorderColor?: string;
}

export interface SwitchProps {
	/** On or off. `bind:value` works. */
	value?: boolean;
	onCheckedChange?: (value: boolean) => void;
	enabled?: boolean;
	colors?: SwitchColors;
	/** What a screen reader says. A switch next to a label needs it. */
	"aria-label"?: string;
	class?: string;
}

export declare const Switch: Component<SwitchProps, object, "value">;

export interface CheckboxColors {
	checkedColor?: string;
	uncheckedColor?: string;
	checkmarkColor?: string;
}

export interface CheckboxProps {
	/** Checked or not. `bind:value` works. */
	value?: boolean;
	onCheckedChange?: (value: boolean) => void;
	enabled?: boolean;
	colors?: CheckboxColors;
	"aria-label"?: string;
	class?: string;
}

export declare const Checkbox: Component<CheckboxProps, object, "value">;

export interface ProgressIndicatorProps {
	/** 0 to 1. Without it, the indicator moves on its own, for a wait of unknown length. */
	progress?: number;
	color?: string;
	trackColor?: string;
	"aria-label"?: string;
	class?: string;
}

/** A line that fills up. Its width is its box's; it is 4 pixels high. */
export declare const LinearProgressIndicator: Component<ProgressIndicatorProps>;

/** A ring. `size` is its width and height in pixels: 40 if not given. */
export declare const CircularProgressIndicator: Component<
	ProgressIndicatorProps & { size?: number }
>;

export interface TextProps {
	children?: Snippet;
	/** Its color. Inside a button it is the button's, and the type is Material's label type. */
	color?: string;
	class?: string;
	style?: string;
}

/** Text, as Jetpack Compose's `Text`: inside a button it takes the button's color. */
export declare const Text: Component<TextProps>;

/** Whether this platform has them: only Android does. */
export declare const available: boolean;
