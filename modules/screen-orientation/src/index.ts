import { device } from "sveltynx/device";
import { nativeModule, type Subscription } from "sveltynx/module";
import {
	Orientation,
	type OrientationChangeEvent,
	type OrientationChangeListener,
	OrientationLock,
	type PlatformOrientationInfo,
	WebOrientationLock,
} from "./types.js";

export type { Subscription } from "sveltynx/module";
export * from "./types.js";

const screenOrientation = nativeModule("ScreenOrientation");

let subscribers: Subscription[] = [];

/** Locks the screen to an orientation. `OrientationLock.OTHER` does nothing. */
export async function lockAsync(orientationLock: OrientationLock): Promise<void> {
	if (!Object.values(OrientationLock).includes(orientationLock)) {
		throw new TypeError(`Invalid Orientation Lock: ${orientationLock}`);
	}
	if (orientationLock === OrientationLock.OTHER) return;
	await screenOrientation.callAsync("lock", orientationLock);
}

/** Locks it with what the platform has: a constant of `ActivityInfo` on Android. */
export async function lockPlatformAsync(options: PlatformOrientationInfo): Promise<void> {
	const { screenOrientationConstantAndroid, screenOrientationArrayIOS, screenOrientationLockWeb } =
		options;
	let platformOrientationParam: number | Orientation[] | WebOrientationLock | undefined;
	if (device.platform === "android" && screenOrientationConstantAndroid !== undefined) {
		if (Number.isNaN(screenOrientationConstantAndroid)) {
			throw new TypeError(
				`lockPlatformAsync Android platform: screenOrientationConstantAndroid cannot be called with ${screenOrientationConstantAndroid}`,
			);
		}
		platformOrientationParam = screenOrientationConstantAndroid;
	} else if (device.platform === "ios" && screenOrientationArrayIOS) {
		if (!Array.isArray(screenOrientationArrayIOS)) {
			throw new TypeError(
				`lockPlatformAsync iOS platform: screenOrientationArrayIOS cannot be called with ${screenOrientationArrayIOS}`,
			);
		}
		const orientations = Object.values(Orientation);
		for (const orientation of screenOrientationArrayIOS) {
			if (!orientations.includes(orientation)) {
				throw new TypeError(
					`lockPlatformAsync iOS platform: ${orientation} is not a valid Orientation`,
				);
			}
		}
		platformOrientationParam = screenOrientationArrayIOS;
	} else if (screenOrientationLockWeb) {
		if (!Object.values(WebOrientationLock).includes(screenOrientationLockWeb)) {
			throw new TypeError(`Invalid Web Orientation Lock: ${screenOrientationLockWeb}`);
		}
		platformOrientationParam = screenOrientationLockWeb;
	}
	if (platformOrientationParam === undefined) {
		throw new TypeError("lockPlatformAsync cannot be called with undefined option properties");
	}
	await screenOrientation.callAsync("lockPlatform", platformOrientationParam);
}

/** The app's own orientation again, as the phone has it in its settings. */
export async function unlockAsync(): Promise<void> {
	await screenOrientation.callAsync("lock", OrientationLock.DEFAULT);
}

export async function getOrientationAsync(): Promise<Orientation> {
	return screenOrientation.callAsync("getOrientation");
}

export async function getOrientationLockAsync(): Promise<OrientationLock> {
	return screenOrientation.callAsync("getOrientationLock");
}

export async function getPlatformOrientationLockAsync(): Promise<PlatformOrientationInfo> {
	const lock = await screenOrientation.callAsync<number | Orientation[]>(
		"getPlatformOrientationLock",
	);
	if (device.platform === "android") return { screenOrientationConstantAndroid: lock as number };
	if (device.platform === "ios") return { screenOrientationArrayIOS: lock as Orientation[] };
	return {};
}

export async function supportsOrientationLockAsync(
	orientationLock: OrientationLock,
): Promise<boolean> {
	if (!Object.values(OrientationLock).includes(orientationLock)) {
		throw new TypeError(`Invalid Orientation Lock: ${orientationLock}`);
	}
	return screenOrientation.callAsync("supportsOrientationLock", orientationLock);
}

/** Calls the listener when the screen turns or changes its size. Desktop reports transitions between portrait and landscape window sizes. */
export function addOrientationChangeListener(listener: OrientationChangeListener): Subscription {
	if (typeof listener !== "function") {
		throw new TypeError(`addOrientationChangeListener cannot be called with ${listener}`);
	}
	const subscription = screenOrientation.on<OrientationChangeEvent>("change", listener);
	subscribers.push(subscription);
	return subscription;
}

export function removeOrientationChangeListeners(): void {
	for (const subscriber of subscribers.splice(0)) subscriber.remove();
}

export function removeOrientationChangeListener(subscription: Subscription): void {
	if (!subscription?.remove) throw new TypeError("Must pass in a valid subscription");
	subscription.remove();
	subscribers = subscribers.filter((subscriber) => subscriber !== subscription);
}
