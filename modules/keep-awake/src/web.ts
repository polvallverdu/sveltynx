/// <reference lib="dom" />
import { NativeError, type Subscription } from "sveltynx/module";
import { keepAwakeHook } from "./hooks.js";
import { KeepAwakeEventState, type KeepAwakeListener } from "./types.js";

export * from "./types.js";

export const ExpoKeepAwakeTag = "ExpoKeepAwakeDefaultTag";

const locks = new Map<string, WakeLockSentinel>();
const isBrowser = () => typeof window !== "undefined" && typeof navigator !== "undefined";

/** `false` where the browser has no Screen Wake Lock, such as Firefox before version 126. */
export async function isAvailableAsync(): Promise<boolean> {
	return isBrowser() && "wakeLock" in navigator;
}

/** @deprecated Use `activateKeepAwakeAsync`. */
export function activateKeepAwake(tag: string = ExpoKeepAwakeTag): Promise<void> {
	console.warn("`activateKeepAwake` is deprecated. Use `activateKeepAwakeAsync` instead.");
	return activateKeepAwakeAsync(tag);
}

/** The browser lets go of the lock when the tab is hidden, and it is not taken again. */
export async function activateKeepAwakeAsync(tag: string = ExpoKeepAwakeTag): Promise<void> {
	if (!isBrowser()) return;
	locks.set(tag, await navigator.wakeLock.request("screen"));
}

export async function deactivateKeepAwake(tag: string = ExpoKeepAwakeTag): Promise<void> {
	if (!isBrowser()) return;
	const lock = locks.get(tag);
	if (!lock) {
		throw new NativeError(
			"ERR_KEEP_AWAKE_TAG_INVALID",
			`The wake lock with tag ${tag} has not activated yet`,
		);
	}
	await lock.release();
	locks.delete(tag);
}

/** Tells when the browser lets go of the lock, such as when the tab is hidden. */
export function addListener(
	tagOrListener: string | KeepAwakeListener,
	listener?: KeepAwakeListener,
): Subscription {
	const tag = typeof tagOrListener === "string" ? tagOrListener : ExpoKeepAwakeTag;
	const call = typeof tagOrListener === "function" ? tagOrListener : listener;
	const tell = () => call?.({ state: KeepAwakeEventState.RELEASE });
	const lock = locks.get(tag);
	lock?.addEventListener("release", tell);
	return { remove: () => lock?.removeEventListener("release", tell) };
}

/** Expo's hook: the screen stays on while the component that calls it is there. */
export const useKeepAwake = keepAwakeHook({
	activateKeepAwakeAsync,
	deactivateKeepAwake,
	addListener: (tag, listener) => addListener(tag, listener),
	// The browser tells when it lets the screen sleep.
	hasListeners: true,
});
