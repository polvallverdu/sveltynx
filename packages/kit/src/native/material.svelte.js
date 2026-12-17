import { getContext, setContext } from "svelte";
import { device, theme } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";

const key = Symbol("material");
const contentKey = Symbol("material content");

/** Whether this platform has Material's controls: only Android does. */
export const available = device.platform === "android";

const refuse = (name) => {
	throw new Error(
		`${name} from @sveltynx/kit/material is Android's own. On ${device.platform}, use the one that \`sveltynx add\` copies in`,
	);
};

// The phone makes a palette once for each scheme and seed.
const palettes = new Map();

/** Every color role, light or dark, from `seedColor` or else from the phone (Material You). */
export function getMaterialColors({ colorScheme = theme.current, seedColor } = {}) {
	if (!available) refuse("getMaterialColors");
	const id = `${colorScheme} ${seedColor ?? ""}`;
	let palette = palettes.get(id);
	if (!palette) {
		palette = nativeModule("Material").call("colors", colorScheme, seedColor ?? null);
		palettes.set(id, palette);
	}
	return palette;
}

/** Whether the colors come from the wallpaper: Android 12 and later. */
export function isDynamicColorAvailable() {
	return available && nativeModule("Material").call("isDynamicColorAvailable") === true;
}

/** Gives the controls inside the colors of a `MaterialTheme`. */
export function provide(read) {
	setContext(key, read);
}

/**
 * The colors of the nearest `MaterialTheme`, or the phone's, as `.current`, which changes with light and
 * dark. Options, or a function that returns them, choose others, as `getMaterialColors` takes them.
 */
export function useMaterialColors(options) {
	if (!available) refuse("useMaterialColors");
	const read = getContext(key);
	const colors = $derived.by(() => {
		const chosen = (typeof options === "function" ? options() : options) ?? {};
		const around = read?.() ?? {};
		return {
			...getMaterialColors({
				colorScheme: chosen.colorScheme ?? around.colorScheme ?? theme.current,
				seedColor: chosen.seedColor ?? around.seedColor,
			}),
			...around.colorOverrides,
			...chosen.colorOverrides,
		};
	});
	return {
		get current() {
			return colors;
		},
	};
}

/** What a control needs from the nearest `MaterialTheme`, and an error where there is no Material. */
export function material(name) {
	if (!available) refuse(name);
	const read = getContext(key);
	return {
		get scheme() {
			return read?.().colorScheme ?? theme.current;
		},
		get seed() {
			return read?.().seedColor;
		},
		get roles() {
			return read?.().colorOverrides ?? {};
		},
	};
}

/** The color of what is in a button, for `Text` inside it. */
export function provideContent(read) {
	setContext(contentKey, read);
}
export function content() {
	return getContext(contentKey);
}
