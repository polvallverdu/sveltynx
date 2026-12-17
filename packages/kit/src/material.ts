import type { Component, Snippet } from "svelte";

/*
 * Material 3's own controls, as Android draws them. They follow Expo UI's `@expo/ui/jetpack-compose`:
 * the same names, and props that mean the same. They exist only on Android: on iOS and on the website
 * they throw. For one component on every platform, copy in `Button`, `Switch` and the others with
 * `sveltynx add`, which use these on Android.
 */

/** Material's color roles. Each control uses some of them, and a color you give wins over its role. */
export interface MaterialColors {
	primary: string;
	onPrimary: string;
	secondaryContainer: string;
	onSecondaryContainer: string;
	onSurface: string;
	onSurfaceVariant: string;
	outline: string;
	outlineVariant: string;
	surfaceContainerHighest: string;
}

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
	/** The text. Jetpack Compose takes it as children; here it is a string, as Material draws it. */
	label: string;
	onClick?: () => void;
	/** `false` dims it and stops taps. */
	enabled?: boolean;
	colors?: ButtonColors;
	/** The outline of an `OutlinedButton`. Jetpack Compose takes it as `border`. */
	borderColor?: string;
	/** The corners' radius, in pixels. Without it the button is a pill, as Material's are. */
	radius?: number;
	"aria-label"?: string;
	class?: string;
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

/** Whether this platform has them: only Android does. */
export declare const available: boolean;
