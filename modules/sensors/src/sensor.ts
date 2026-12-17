/// <reference lib="dom" />
import { type PermissionResponse, PermissionStatus, type Subscription } from "sveltynx/module";
import type { Listener } from "./types.js";

export type { PermissionResponse, Subscription } from "sveltynx/module";
export { PermissionStatus } from "sveltynx/module";

/** What a sensor needs from the phone, or the browser. */
export type Backend<Measurement> = {
	isAvailable(): Promise<boolean>;
	/** Starts it, and stops it when the last subscription is removed. */
	listen(listener: Listener<Measurement>): Subscription;
	setUpdateInterval?(intervalMs: number): void;
	getPermissions?(): Promise<PermissionResponse>;
	requestPermissions?(): Promise<PermissionResponse>;
};

export const defaultPermissionsResponse: PermissionResponse = {
	granted: true,
	expires: "never",
	canAskAgain: true,
	status: PermissionStatus.GRANTED,
};

let platform = "this platform";
export const setPlatform = (name: string) => {
	platform = name;
};

export default class DeviceSensor<Measurement> {
	readonly #subscriptions = new Set<Subscription>();

	constructor(readonly backend: Backend<Measurement>) {}

	/** The sensor runs while there is a listener, and sleeps when the page is not in front. */
	addListener(listener: Listener<Measurement>): Subscription {
		const inner = this.backend.listen(listener);
		const subscription: Subscription = {
			remove: () => {
				this.#subscriptions.delete(subscription);
				inner.remove();
			},
		};
		this.#subscriptions.add(subscription);
		return subscription;
	}

	hasListeners(): boolean {
		return this.#subscriptions.size > 0;
	}

	getListenerCount(): number {
		return this.#subscriptions.size;
	}

	removeAllListeners(): void {
		for (const subscription of [...this.#subscriptions]) subscription.remove();
	}

	removeSubscription(subscription: Subscription): void {
		subscription.remove();
	}

	/** In milliseconds. The default is 100, and 16 or so for the device motion. */
	setUpdateInterval(intervalMs: number): void {
		if (this.backend.setUpdateInterval) this.backend.setUpdateInterval(intervalMs);
		else console.warn(`expo-sensors: setUpdateInterval() is not supported on ${platform}`);
	}

	async isAvailableAsync(): Promise<boolean> {
		return this.backend.isAvailable();
	}

	async getPermissionsAsync(): Promise<PermissionResponse> {
		return this.backend.getPermissions ? this.backend.getPermissions() : defaultPermissionsResponse;
	}

	async requestPermissionsAsync(): Promise<PermissionResponse> {
		return this.backend.requestPermissions
			? this.backend.requestPermissions()
			: defaultPermissionsResponse;
	}
}
