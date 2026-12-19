import { device } from "sveltynx/device";
import { NativeError, nativeModule, type Subscription } from "sveltynx/module";
import { keepAwakeHook } from "./hooks.js";
import type { KeepAwakeListener } from "./types.js";

export * from "./types.js";

const keepAwake = nativeModule("KeepAwake");

/** The tag of the calls that give none. */
export const ExpoKeepAwakeTag = "ExpoKeepAwakeDefaultTag";

/** `true` on a phone. A browser may not have it. */
export async function isAvailableAsync(): Promise<boolean> {
	return device.platform !== "desktop" || keepAwake.isAvailable;
}

/** @deprecated Use `activateKeepAwakeAsync`. */
export function activateKeepAwake(tag: string = ExpoKeepAwakeTag): Promise<void> {
	console.warn("`activateKeepAwake` is deprecated. Use `activateKeepAwakeAsync` instead.");
	return activateKeepAwakeAsync(tag);
}

/**
 * The screen stays on until `deactivateKeepAwake` is called with the same tag. With several tags,
 * each has to be deactivated. It also ends with the page.
 */
export async function activateKeepAwakeAsync(tag: string = ExpoKeepAwakeTag): Promise<void> {
	await keepAwake.callAsync("activate", tag);
}

export async function deactivateKeepAwake(tag: string = ExpoKeepAwakeTag): Promise<void> {
	await keepAwake.callAsync("deactivate", tag);
}

/** Only on the web. A phone has no event, and this throws, as in Expo. */
export function addListener(
	_tagOrListener: string | KeepAwakeListener,
	_listener?: KeepAwakeListener,
): Subscription {
	throw new NativeError(
		"ERR_UNAVAILABLE",
		"The method or property ExpoKeepAwake.addListenerForTag is not available on a phone",
	);
}

/** Expo's hook: the screen stays on while the component that calls it is there. */
export const useKeepAwake = keepAwakeHook({
	activateKeepAwakeAsync,
	deactivateKeepAwake,
	addListener: (tag, listener) => addListener(tag, listener),
	// A phone has no event.
	hasListeners: false,
});
