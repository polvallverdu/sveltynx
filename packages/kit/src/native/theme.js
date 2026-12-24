import tokens from "@sveltynx/kit/theme";
import { device, theme } from "sveltynx/device";
import { controls } from "./controls.svelte.js";

/** The colors of the app's `src/theme.json`, light or dark. The build puts that file here. */
export const colors = () => tokens[theme.current];

/** Material's roles for the small controls, in the colors of `theme.json`. */
export function controlRoles(c = colors()) {
	return {
		primary: c.primary,
		onPrimary: c["primary-foreground"],
		onSurface: c.foreground,
		onSurfaceVariant: c["muted-foreground"],
		outline: c["muted-foreground"],
		surfaceContainerHighest: c.input,
		secondaryContainer: c.input,
	};
}

/**
 * Whose control to show: `ios` or `android` for the system's own, or nothing for the one drawn in
 * `../drawn`. `native` is the component's prop, which wins over `controls.native`.
 */
export function system(native) {
	const { platform } = device;
	return (native ?? controls.native) && (platform === "ios" || platform === "android")
		? platform
		: undefined;
}
