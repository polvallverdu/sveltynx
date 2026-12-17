import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";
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
	LocationSubscription,
} from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";
export { LocationAccuracy as Accuracy } from "./types.js";

const native = nativeModule("Location");

export const getForegroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	native.callAsync("getPermissions");

/** Asks the user for the location while the app is open. */
export const requestForegroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	native.callAsync("requestPermissions");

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
	kind: "position" | "heading",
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
			native.call("unwatch", id);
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
