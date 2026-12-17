import { createSubscriber } from "svelte/reactivity";
import type { Subscription } from "sveltynx/module";
import type { NotificationResponse } from "./types.js";

export interface LastNotificationResponseFunctions {
	getLastNotificationResponse(): NotificationResponse | null;
	addNotificationResponseReceivedListener(
		listener: (event: NotificationResponse) => void,
	): Subscription;
	addNotificationResponseClearedListener(listener: () => void): Subscription;
}

/** What `LastNotificationResponse` is made of: the functions of the phone or of the browser. */
export class LastNotificationResponseBase {
	#current: NotificationResponse | null | undefined = undefined;
	#subscribe: () => void;

	constructor(functions: LastNotificationResponseFunctions) {
		this.#subscribe = createSubscriber((update) => {
			const set = (response: NotificationResponse | null) => {
				// As Expo: a new tap only if it is of another notification.
				const next =
					!response || !this.#current
						? response
						: this.#current.notification.request.identifier !==
								response.notification.request.identifier
							? response
							: this.#current;
				if (next === this.#current) return;
				this.#current = next;
				update();
			};
			set(functions.getLastNotificationResponse());
			const taps = functions.addNotificationResponseReceivedListener(set);
			const clears = functions.addNotificationResponseClearedListener(() => set(null));
			return () => {
				taps.remove();
				clears.remove();
			};
		});
	}

	/**
	 * The notification the user tapped last: `null` if none, and `undefined` until it is known, which
	 * is as soon as a component reads it.
	 */
	get current(): NotificationResponse | null | undefined {
		this.#subscribe();
		return this.#current;
	}
}
