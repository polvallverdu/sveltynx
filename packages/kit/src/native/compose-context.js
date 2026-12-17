import { getContext, setContext } from "svelte";
import { device } from "sveltynx/device";

export const available = device.platform === "android";
const key = Symbol("Compose host");

export function requireCompose(name) {
	if (!available) {
		throw new Error(
			`${name} from @sveltynx/kit/jetpack-compose needs Android. For one component on every platform, use @sveltynx/kit/ui.`,
		);
	}
}

/** Marks what is inside as Compose's to lay out. */
export function enterHost() {
	setContext(key, true);
}

/** Whether a `<Host>` is around. A view outside one makes its own. */
export function inHost() {
	return getContext(key) === true;
}
