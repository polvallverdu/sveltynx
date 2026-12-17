import { onMount } from "svelte";
import type { Subscription } from "sveltynx/module";
import type { KeepAwakeListener, KeepAwakeOptions } from "./types.js";

interface KeepAwake {
	activateKeepAwakeAsync(tag: string): Promise<void>;
	deactivateKeepAwake(tag: string): Promise<void>;
	addListener(tag: string, listener: KeepAwakeListener): Subscription;
	hasListeners: boolean;
}

let count = 0;

/** Expo's hook, made of the functions of the phone or of the browser. */
export function keepAwakeHook(keepAwake: KeepAwake) {
	/**
	 * Keeps the screen on while the component that calls it is there. Call it while the component
	 * starts, as any `onMount`. Without a tag it uses one of its own, so that two components do not
	 * release each other's.
	 */
	return function useKeepAwake(tag?: string, options?: KeepAwakeOptions): void {
		const ownTag = tag ?? `ExpoKeepAwakeHook${++count}`;
		onMount(() => {
			let mounted = true;
			let subscription: Subscription | undefined;
			keepAwake
				.activateKeepAwakeAsync(ownTag)
				.then(() => {
					if (mounted && keepAwake.hasListeners && options?.listener) {
						subscription = keepAwake.addListener(ownTag, options.listener);
					}
				})
				.catch(() => {});
			return () => {
				mounted = false;
				subscription?.remove();
				keepAwake.deactivateKeepAwake(ownTag).catch(() => {});
			};
		});
	};
}
