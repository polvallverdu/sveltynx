/// <reference lib="dom" />

import { device } from "sveltynx/device";
import { NativeError, nativeModule, Permission, type PermissionResponse } from "sveltynx/module";
import type {
	LocationCallback,
	LocationErrorCallback,
	LocationGeocodedAddress,
	LocationGeocodedLocation,
	LocationHeadingCallback,
	LocationHeadingObject,
	LocationLastKnownOptions,
	LocationObject,
	LocationOptions,
	LocationPermissionResponse,
	LocationProviderStatus,
	LocationRegion,
	LocationSubscription,
	LocationTaskOptions,
	MotionActivityCallback,
	MotionActivityObject,
	MotionActivityOptions,
} from "./types.js";
import { LocationAccuracy } from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";
export {
	LocationAccuracy as Accuracy,
	LocationActivityType as ActivityType,
	LocationGeofencingEventType as GeofencingEventType,
	LocationGeofencingRegionState as GeofencingRegionState,
} from "./types.js";

const native = nativeModule("Location");

export const getForegroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	native.callAsync("getPermissions");

/** Asks the user for the location while the app is open. */
export const requestForegroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	native.callAsync("requestPermissions");

/**
 * The location while the app is in the background. On Android 10 and later the app's
 * `android/app/src/main/AndroidManifest.xml` needs `ACCESS_BACKGROUND_LOCATION`; without it this
 * throws, as in Expo.
 */
export const getBackgroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	native.callAsync("getBackgroundPermissions");

/** Asks for it, after the location while the app is open. Android 11 opens the settings for it. */
export const requestBackgroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	native.callAsync("requestBackgroundPermissions");

/** What the user is doing, such as walking. Android 10 and later ask for `ACTIVITY_RECOGNITION`. */
export const getMotionActivityPermissionsAsync = (): Promise<PermissionResponse> =>
	native.callAsync("getMotionPermissions");

export const requestMotionActivityPermissionsAsync = (): Promise<PermissionResponse> =>
	native.callAsync("requestMotionPermissions");

/** Whether the location is on in the phone's settings. */
export const hasServicesEnabledAsync = async (): Promise<boolean> =>
	(await getProviderStatusAsync()).locationServicesEnabled;

export const getProviderStatusAsync = (): Promise<LocationProviderStatus> =>
	native.callAsync("status");

/** Opens the phone's settings if the location is off there. It fails if it stays so. Android only. */
export async function enableNetworkProviderAsync(): Promise<void> {
	if (device.platform !== "android") {
		throw new Error(
			"Location.enableNetworkProviderAsync is only on Android. iOS has no such setting",
		);
	}
	await native.callAsync("openSettings");
}

/** Finds out where the phone is. It can take some seconds. */
export const getCurrentPositionAsync = (options: LocationOptions = {}): Promise<LocationObject> =>
	native.callAsync("current", options);

/** The last place that the phone knew, without looking for a new one. */
export const getLastKnownPositionAsync = (
	options: LocationLastKnownOptions = {},
): Promise<LocationObject | null> => native.callAsync("lastKnown", options);

let watches = 0;

async function watch<Data>(
	kind: "position" | "heading" | "motion",
	options: LocationOptions,
	callback: (data: Data) => unknown,
	errorHandler?: LocationErrorCallback,
): Promise<LocationSubscription> {
	const id = ++watches;
	const heard = [
		native.on<{ id: number; data: Data }>(kind, (event) => {
			if (event.id === id) callback(event.data);
		}),
		native.on<{ id: number; reason: string }>("error", (event) => {
			if (event.id === id) errorHandler?.(event.reason);
		}),
	];
	const stop = () => {
		for (const subscription of heard.splice(0)) subscription.remove();
	};
	try {
		await native.callAsync("watch", id, kind, options);
	} catch (error) {
		stop();
		throw error;
	}
	return {
		remove() {
			if (!heard.length) return;
			stop();
			if (device.platform === "desktop") void native.callAsync("unwatch", id).catch(console.error);
			else native.call("unwatch", id);
		},
	};
}

/** Tells each new place of the phone, while the app is open. */
export const watchPositionAsync = (
	options: LocationOptions,
	callback: LocationCallback,
	errorHandler?: LocationErrorCallback,
): Promise<LocationSubscription> => watch("position", options, callback, errorHandler);

/** Tells where the phone points, each time it turns. */
export const watchHeadingAsync = (
	callback: LocationHeadingCallback,
	errorHandler?: LocationErrorCallback,
): Promise<LocationSubscription> => watch("heading", {}, callback, errorHandler);

/** Where the phone points. It waits a little for the compass to be sure. */
export function getHeadingAsync(): Promise<LocationHeadingObject> {
	return new Promise((resolve, reject) => {
		let tries = 0;
		const watching = watchHeadingAsync(
			(heading) => {
				if (heading.accuracy <= 1 && tries++ <= 5) return;
				resolve(heading);
				watching.then((subscription) => subscription.remove());
			},
			(reason) => {
				reject(new Error(reason));
				watching.then((subscription) => subscription.remove());
			},
		);
		watching.catch(reject);
	});
}

/**
 * Tells what the user is doing, such as walking, each time it changes, while the app is open. On
 * Android it needs `location.motionActivityPlayServicesEnabled` in sveltynx.config.js, and the
 * permission first. iOS asks for it.
 */
export const watchMotionActivityAsync = (
	callback: MotionActivityCallback,
	errorHandler?: LocationErrorCallback,
): Promise<LocationSubscription> => watch("motion", {}, callback, errorHandler);

/** What the user is doing now: the next thing that `watchMotionActivityAsync` would tell. */
export async function getMotionActivityAsync({
	timeout,
}: MotionActivityOptions = {}): Promise<MotionActivityObject> {
	if (timeout !== undefined && !(Number.isFinite(timeout) && timeout > 0)) {
		throw new NativeError(
			"ERR_LOCATION_INVALID_TIMEOUT",
			`\`timeout\` must be a positive, finite number of milliseconds. Got ${timeout} instead.`,
		);
	}
	let watching: LocationSubscription | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await new Promise((resolve, reject) => {
			watchMotionActivityAsync(resolve, (reason) => reject(new Error(reason))).then((started) => {
				watching = started;
				if (timeout === undefined) return;
				timer = setTimeout(() => {
					const why = `No motion activity update arrived within ${timeout} ms.`;
					reject(new NativeError("ERR_LOCATION_MOTION_ACTIVITY_TIMEOUT", why));
				}, timeout);
			}, reject);
		});
	} finally {
		// Lynx throws at `clearTimeout(undefined)`, and that would hide the error.
		if (timer !== undefined) clearTimeout(timer);
		watching?.remove();
	}
}

/** The places that an address can be. The phone asks Google or Apple. */
export async function geocodeAsync(address: string): Promise<LocationGeocodedLocation[]> {
	if (typeof address !== "string") {
		throw new TypeError(`Address to geocode must be a string. Got ${address} instead.`);
	}
	return native.callAsync("geocode", address);
}

/** The addresses of a place. */
export async function reverseGeocodeAsync(
	location: Pick<LocationGeocodedLocation, "latitude" | "longitude">,
): Promise<LocationGeocodedAddress[]> {
	const { latitude, longitude } = location;
	if (typeof latitude !== "number" || typeof longitude !== "number") {
		throw new TypeError(
			"Location to reverse-geocode must be an object with number properties `latitude` and `longitude`.",
		);
	}
	return native.callAsync("reverseGeocode", latitude, longitude);
}

/** The permission to know where the phone is while the app is open. Read `granted` or `current` in a component, and call `request()`. */
export class LocationPermission extends Permission<LocationPermissionResponse> {
	constructor() {
		super({ get: getForegroundPermissionsAsync, request: requestForegroundPermissionsAsync });
	}
}

/** The permission to know where the phone is while the app is in the background. */
export class BackgroundLocationPermission extends Permission<LocationPermissionResponse> {
	constructor() {
		super({ get: getBackgroundPermissionsAsync, request: requestBackgroundPermissionsAsync });
	}
}

/** The permission to know what the user is doing, such as walking or driving. */
export class MotionActivityPermission extends Permission {
	constructor() {
		super({
			get: getMotionActivityPermissionsAsync,
			request: requestMotionActivityPermissionsAsync,
		});
	}
}

function validateTask(name: unknown): void {
	if (!name || typeof name !== "string")
		throw new TypeError("`taskName` must be a non-empty string.");
}

/** Whether the app can follow the phone in the background, which `sveltynx.config.js` turns on. */
export const isBackgroundLocationAvailableAsync = async (): Promise<boolean> =>
	(await getProviderStatusAsync()).backgroundModeEnabled;

/**
 * Sends positions to a task in `src/tasks.ts`, also while the app is closed. The task gets
 * `{ locations }`. Started while the app is open, it needs no background permission on iOS, nor on
 * Android with `foregroundService`.
 */
export async function startLocationUpdatesAsync(
	taskName: string,
	options: LocationTaskOptions = { accuracy: LocationAccuracy.Balanced },
): Promise<void> {
	validateTask(taskName);
	await native.callAsync("startUpdates", taskName, options);
}

export async function stopLocationUpdatesAsync(taskName: string): Promise<void> {
	validateTask(taskName);
	await native.callAsync("stopUpdates", taskName);
}

export async function hasStartedLocationUpdatesAsync(taskName: string): Promise<boolean> {
	validateTask(taskName);
	return native.callAsync("hasStarted", taskName, "location");
}

/**
 * Tells a task in `src/tasks.ts` when the phone enters or leaves one of the regions, also while the
 * app is closed. The task gets `{ eventType, region }`. Calling it again replaces the regions.
 */
export async function startGeofencingAsync(
	taskName: string,
	regions: LocationRegion[] = [],
): Promise<void> {
	validateTask(taskName);
	if (!regions || regions.length === 0) {
		throw new Error(
			"Regions array cannot be empty. Use `stopGeofencingAsync` if you want to stop geofencing all regions",
		);
	}
	for (const region of regions) {
		for (const key of ["latitude", "longitude", "radius"] as const) {
			if (typeof region[key] !== "number") {
				throw new TypeError(`Region's ${key} must be a number. Got '${region[key]}' instead.`);
			}
		}
	}
	await native.callAsync("startGeofencing", taskName, { regions });
}

export async function stopGeofencingAsync(taskName: string): Promise<void> {
	validateTask(taskName);
	await native.callAsync("stopGeofencing", taskName);
}

export async function hasStartedGeofencingAsync(taskName: string): Promise<boolean> {
	validateTask(taskName);
	return native.callAsync("hasStarted", taskName, "geofencing");
}
