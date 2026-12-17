import { getContext, setContext } from "svelte";
import { device, theme } from "sveltynx/device";

const key = Symbol("material");

/** Whether this platform has Material's controls: only Android does. */
export const available = device.platform === "android";

/** Gives the controls inside the colors of a `MaterialTheme`. */
export function provide(read) {
	setContext(key, read);
}

/** What a control needs from the nearest `MaterialTheme`, and an error where there is no Material. */
export function material(name) {
	if (!available) {
		throw new Error(
			`${name} from @sveltynx/kit/material is Android's own. On ${device.platform}, use the one that \`sveltynx add\` copies in`,
		);
	}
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
