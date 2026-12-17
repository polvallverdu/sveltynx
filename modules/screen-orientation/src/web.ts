/// <reference lib="dom" />
import type { Subscription } from "sveltynx/module";
import {
	Orientation,
	type OrientationChangeEvent,
	type OrientationChangeListener,
	OrientationLock,
	type PlatformOrientationInfo,
	WebOrientation,
	WebOrientationLock,
} from "./types.js";

export type { Subscription } from "sveltynx/module";
export * from "./types.js";

const LOCKS: Record<number, WebOrientationLock> = {
	[OrientationLock.DEFAULT]: WebOrientationLock.NATURAL,
	[OrientationLock.ALL]: WebOrientationLock.ANY,
	[OrientationLock.PORTRAIT]: WebOrientationLock.PORTRAIT,
	[OrientationLock.PORTRAIT_UP]: WebOrientationLock.PORTRAIT_PRIMARY,
	[OrientationLock.PORTRAIT_DOWN]: WebOrientationLock.PORTRAIT_SECONDARY,
	[OrientationLock.LANDSCAPE]: WebOrientationLock.LANDSCAPE,
	[OrientationLock.LANDSCAPE_LEFT]: WebOrientationLock.LANDSCAPE_PRIMARY,
	[OrientationLock.LANDSCAPE_RIGHT]: WebOrientationLock.LANDSCAPE_SECONDARY,
};

const ORIENTATIONS: Record<string, Orientation> = {
	[WebOrientation.PORTRAIT_PRIMARY]: Orientation.PORTRAIT_UP,
	[WebOrientation.PORTRAIT_SECONDARY]: Orientation.PORTRAIT_DOWN,
	[WebOrientation.LANDSCAPE_PRIMARY]: Orientation.LANDSCAPE_LEFT,
	[WebOrientation.LANDSCAPE_SECONDARY]: Orientation.LANDSCAPE_RIGHT,
};

let lastLock = OrientationLock.UNKNOWN;
let lastWebLock = WebOrientationLock.UNKNOWN;
let subscribers: Subscription[] = [];

const screenOrientation = () =>
	typeof window === "undefined" ? undefined : window.screen?.orientation;

async function lockWeb(lock: WebOrientationLock): Promise<void> {
	if (lock === WebOrientationLock.UNKNOWN) {
		throw new Error(
			"WebOrientationLock.UNKNOWN is not a valid lock that can be applied to the device.",
		);
	}
	const orientation = screenOrientation();
	if (!orientation || typeof orientation.lock !== "function") {
		throw new Error("The browser doesn't support locking screen orientation.");
	}
	await orientation.lock(lock as OrientationLockType);
}

export async function lockAsync(orientationLock: OrientationLock): Promise<void> {
	if (!Object.values(OrientationLock).includes(orientationLock)) {
		throw new TypeError(`Invalid Orientation Lock: ${orientationLock}`);
	}
	if (orientationLock === OrientationLock.OTHER) return;
	const lock = LOCKS[orientationLock];
	if (!lock) throw new TypeError(`Invalid Orientation Lock: ${orientationLock}`);
	await lockWeb(lock);
	lastLock = orientationLock;
}

export async function lockPlatformAsync(options: PlatformOrientationInfo): Promise<void> {
	const lock = options.screenOrientationLockWeb;
	if (!lock) {
		throw new TypeError("lockPlatformAsync cannot be called with undefined option properties");
	}
	if (!Object.values(WebOrientationLock).includes(lock)) {
		throw new TypeError(`Invalid Web Orientation Lock: ${lock}`);
	}
	await lockWeb(lock);
	lastWebLock = lock;
	lastLock = OrientationLock.OTHER;
}

/** Expo locks to the natural orientation here. This lets go of the lock. */
export async function unlockAsync(): Promise<void> {
	const orientation = screenOrientation();
	if (!orientation || typeof orientation.unlock !== "function") {
		throw new Error("The browser doesn't support unlocking screen orientation.");
	}
	orientation.unlock();
	lastLock = OrientationLock.DEFAULT;
}

export async function getOrientationAsync(): Promise<Orientation> {
	return ORIENTATIONS[screenOrientation()?.type ?? ""] ?? Orientation.UNKNOWN;
}

/** The browser does not tell, so this is the last lock that the page gave. */
export async function getOrientationLockAsync(): Promise<OrientationLock> {
	return lastLock;
}

export async function getPlatformOrientationLockAsync(): Promise<PlatformOrientationInfo> {
	return { screenOrientationLockWeb: lastWebLock };
}

export async function supportsOrientationLockAsync(
	orientationLock: OrientationLock,
): Promise<boolean> {
	if (!Object.values(OrientationLock).includes(orientationLock)) {
		throw new TypeError(`Invalid Orientation Lock: ${orientationLock}`);
	}
	return orientationLock in LOCKS;
}

export function addOrientationChangeListener(listener: OrientationChangeListener): Subscription {
	if (typeof listener !== "function") {
		throw new TypeError(`addOrientationChangeListener cannot be called with ${listener}`);
	}
	const orientation = screenOrientation();
	const tell = async () => {
		const event: OrientationChangeEvent = {
			orientationLock: await getOrientationLockAsync(),
			orientationInfo: { orientation: await getOrientationAsync() },
		};
		listener(event);
	};
	orientation?.addEventListener("change", tell);
	const subscription = { remove: () => orientation?.removeEventListener("change", tell) };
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
