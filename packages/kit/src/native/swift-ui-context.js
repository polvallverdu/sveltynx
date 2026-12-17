import { getContext, setContext } from "svelte";
import { device } from "sveltynx/device";

export const available = device.platform === "ios";
const key = Symbol("SwiftUI host");

export function requireSwiftUI(name) {
	if (!available) {
		throw new Error(
			`${name} from @sveltynx/kit/swift-ui needs iOS. For one component on every platform, use @sveltynx/kit/ui.`,
		);
	}
}

/** Marks what is inside as SwiftUI's to lay out. */
export function enterHost() {
	setContext(key, true);
}

/** Whether a `<Host>` is around. A view outside one makes its own. */
export function inHost() {
	return getContext(key) === true;
}
