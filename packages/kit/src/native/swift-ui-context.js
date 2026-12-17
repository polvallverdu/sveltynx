import { getContext, setContext } from "svelte";
import { device, theme } from "sveltynx/device";

export const available = device.platform === "ios";
const key = Symbol("SwiftUI host");

export function requireSwiftUI(name) {
	if (!available) {
		throw new Error(
			`${name} from @sveltynx/kit/swift-ui needs iOS. For a cross-platform control, use \`sveltynx add\`.`,
		);
	}
	return getContext(key) ?? (() => theme.current);
}

export function provideSwiftUI(read) {
	setContext(key, read);
}
