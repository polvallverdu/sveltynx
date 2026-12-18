import { createSubscriber } from "svelte/reactivity";
import type { Subscription } from "sveltynx/module";
import type { Action } from "./types.js";

/** The last action, which every component that reads it follows. */
export function latestAction(
	initial: Action | undefined,
	listen: (listener: (action: Action) => void) => Subscription,
): { readonly current: Action | null } {
	let latest = initial ?? null;
	let changed: (() => void) | undefined;
	// From the start, as the action that opens a page comes before the page reads it.
	listen((action) => {
		latest = action;
		changed?.();
	});
	const subscribe = createSubscriber((update) => {
		changed = update;
		return () => {
			changed = undefined;
		};
	});
	return {
		get current() {
			subscribe();
			return latest;
		},
	};
}

/** Expo's `useQuickAction`, as an object that a component reads. */
export class QuickActionBase {
	#latest: { readonly current: Action | null };

	constructor(latest: { readonly current: Action | null }) {
		this.#latest = latest;
	}

	/** The last action that opened the app, or `null` when none did. */
	get current(): Action | null {
		return this.#latest.current;
	}
}
