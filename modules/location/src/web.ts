import {
	NativeError,
	Permission,
	type PermissionResponse,
	PermissionStatus,
} from "sveltynx/module";
import {
	LocationAccuracy,
	type LocationCallback,
	type LocationErrorCallback,
	type LocationGeocodedAddress,
	type LocationGeocodedLocation,
	type LocationHeadingCallback,
	type LocationHeadingObject,
	type LocationLastKnownOptions,
	type LocationObject,
	type LocationOptions,
	type LocationPermissionResponse,
	type LocationProviderStatus,
	type LocationSubscription,
	type MotionActivityCallback,
	type MotionActivityObject,
	type MotionActivityOptions,
} from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";
export {
	LocationAccuracy as Accuracy,
	LocationActivityType as ActivityType,
	LocationGeofencingEventType as GeofencingEventType,
	LocationGeofencingRegionState as GeofencingRegionState,
} from "./types.js";

type Position = Pick<LocationObject, "coords" | "timestamp">;
type PositionError = { code: number; message: string };
interface PositionOptions {
	enableHighAccuracy?: boolean;
	maximumAge?: number;
}
interface Geolocation {
	getCurrentPosition(
		found: (position: Position) => void,
		failed: (error: PositionError) => void,
		options?: PositionOptions,
	): void;
	watchPosition(
		found: (position: Position) => void,
		failed: (error: PositionError) => void,
		options?: PositionOptions,
	): number;
	clearWatch(id: number): void;
}
declare const navigator:
	| {
			geolocation?: Geolocation;
			permissions?: { query(what: { name: "geolocation" }): Promise<{ state: string }> };
	  }
	| undefined;

const PERMISSION_DENIED = 1;
let last: LocationObject | null = null;

function geolocation(): Geolocation {
	const found = typeof navigator === "undefined" ? undefined : navigator.geolocation;
	if (!found) throw new Error("This browser does not tell the location");
	return found;
}

/** The browser's object has getters, which JSON and a copy would miss. */
function read({ coords, timestamp }: Position): LocationObject {
	const { latitude, longitude, altitude, accuracy, altitudeAccuracy, heading, speed } = coords;
	last = {
		coords: { latitude, longitude, altitude, accuracy, altitudeAccuracy, heading, speed },
		timestamp,
	};
	return last;
}

const isExact = ({ accuracy = LocationAccuracy.Balanced }: LocationOptions) =>
	accuracy > LocationAccuracy.Balanced;

const response = (status: PermissionStatus): PermissionResponse => ({
	status,
	granted: status === PermissionStatus.GRANTED,
	canAskAgain: status !== PermissionStatus.DENIED,
	expires: "never",
});

export async function getForegroundPermissionsAsync(): Promise<LocationPermissionResponse> {
	const permissions = typeof navigator === "undefined" ? undefined : navigator.permissions;
	const state = (await permissions?.query({ name: "geolocation" }))?.state;
	if (state === "granted" || state === "denied") return response(state);
	return response(PermissionStatus.UNDETERMINED);
}

/** A browser does not tell the background from the foreground. */
export const getBackgroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	getForegroundPermissionsAsync();

export const requestBackgroundPermissionsAsync = (): Promise<LocationPermissionResponse> =>
	requestForegroundPermissionsAsync();

/** A browser cannot tell what the user is doing, as in Expo. */
const noMotion = (): PermissionResponse => ({
	status: PermissionStatus.UNDETERMINED,
	granted: false,
	canAskAgain: false,
	expires: "never",
});

export const getMotionActivityPermissionsAsync = async (): Promise<PermissionResponse> =>
	noMotion();

export const requestMotionActivityPermissionsAsync = async (): Promise<PermissionResponse> =>
	noMotion();

export async function requestForegroundPermissionsAsync(): Promise<LocationPermissionResponse> {
	const known = await getForegroundPermissionsAsync();
	if (known.status !== PermissionStatus.UNDETERMINED) return known;
	// A browser asks only when a page wants the position.
	return new Promise((resolve) => {
		geolocation().getCurrentPosition(
			(position) => {
				read(position);
				resolve(response(PermissionStatus.GRANTED));
			},
			({ code }) =>
				resolve(
					response(code === PERMISSION_DENIED ? PermissionStatus.DENIED : PermissionStatus.GRANTED),
				),
		);
	});
}

export const hasServicesEnabledAsync = async (): Promise<boolean> =>
	typeof navigator !== "undefined" && !!navigator.geolocation;

export const getProviderStatusAsync = async (): Promise<LocationProviderStatus> => ({
	locationServicesEnabled: await hasServicesEnabledAsync(),
	backgroundModeEnabled: false,
});

export const enableNetworkProviderAsync = async (): Promise<void> =>
	refuse("enableNetworkProviderAsync", "Only Android has such a setting");

export async function getCurrentPositionAsync(
	options: LocationOptions = {},
): Promise<LocationObject> {
	return new Promise((resolve, reject) => {
		geolocation().getCurrentPosition(
			(position) => resolve(read(position)),
			({ code, message }) => reject(Object.assign(new Error(message), { code })),
			{ maximumAge: Number.POSITIVE_INFINITY, enableHighAccuracy: isExact(options) },
		);
	});
}

export async function getLastKnownPositionAsync({
	maxAge = Number.POSITIVE_INFINITY,
	requiredAccuracy = Number.POSITIVE_INFINITY,
}: LocationLastKnownOptions = {}): Promise<LocationObject | null> {
	if (!last || Date.now() - last.timestamp > maxAge) return null;
	return (last.coords.accuracy ?? Number.POSITIVE_INFINITY) <= requiredAccuracy ? last : null;
}

export async function watchPositionAsync(
	options: LocationOptions,
	callback: LocationCallback,
	errorHandler?: LocationErrorCallback,
): Promise<LocationSubscription> {
	const source = geolocation();
	const id = source.watchPosition(
		(position) => callback(read(position)),
		({ message }) => errorHandler?.(message),
		{ enableHighAccuracy: isExact(options) },
	);
	return { remove: () => source.clearWatch(id) };
}

const refuse = (name: string, why: string): never => {
	throw new Error(`Location.${name} is not in browsers. ${why}`);
};
const NO_COMPASS = "Only some of them have a compass, and each its own way to read it";
const NO_MOTION = "They do not know what the user is doing";
const NO_GEOCODER = "Ask a geocoding service from your server";

export const watchHeadingAsync = async (
	_callback: LocationHeadingCallback,
	_errorHandler?: LocationErrorCallback,
): Promise<LocationSubscription> => refuse("watchHeadingAsync", NO_COMPASS);
export const getHeadingAsync = async (): Promise<LocationHeadingObject> =>
	refuse("getHeadingAsync", NO_COMPASS);
export const watchMotionActivityAsync = async (
	_callback: MotionActivityCallback,
	_errorHandler?: LocationErrorCallback,
): Promise<LocationSubscription> => refuse("watchMotionActivityAsync", NO_MOTION);
export const getMotionActivityAsync = async (
	_options?: MotionActivityOptions,
): Promise<MotionActivityObject> => refuse("getMotionActivityAsync", NO_MOTION);
export const geocodeAsync = async (_address: string): Promise<LocationGeocodedLocation[]> =>
	refuse("geocodeAsync", NO_GEOCODER);
export const reverseGeocodeAsync = async (
	_location: Pick<LocationGeocodedLocation, "latitude" | "longitude">,
): Promise<LocationGeocodedAddress[]> => refuse("reverseGeocodeAsync", NO_GEOCODER);

/** The permission to know where the phone is while the app is open. Read `granted` or `current` in a component, and call `request()`. */
export class LocationPermission extends Permission<LocationPermissionResponse> {
	constructor() {
		super({ get: getForegroundPermissionsAsync, request: requestForegroundPermissionsAsync });
	}
}

export class BackgroundLocationPermission extends Permission<LocationPermissionResponse> {
	constructor() {
		super({ get: getBackgroundPermissionsAsync, request: requestBackgroundPermissionsAsync });
	}
}

export class MotionActivityPermission extends Permission {
	constructor() {
		super({
			get: getMotionActivityPermissionsAsync,
			request: requestMotionActivityPermissionsAsync,
		});
	}
}

// A page gets positions only while it is open, so nothing follows the phone in the background.
const noBackground = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`Location.${name} is not available on web: a closed page cannot run tasks.`,
	);

export const isBackgroundLocationAvailableAsync = async (): Promise<boolean> => false;

export async function startLocationUpdatesAsync(
	_taskName: string,
	_options?: unknown,
): Promise<void> {
	throw noBackground("startLocationUpdatesAsync");
}

export async function stopLocationUpdatesAsync(_taskName: string): Promise<void> {
	throw noBackground("stopLocationUpdatesAsync");
}

export async function hasStartedLocationUpdatesAsync(_taskName: string): Promise<boolean> {
	throw noBackground("hasStartedLocationUpdatesAsync");
}

export async function startGeofencingAsync(_taskName: string, _regions?: unknown): Promise<void> {
	throw noBackground("startGeofencingAsync");
}

export async function stopGeofencingAsync(_taskName: string): Promise<void> {
	throw noBackground("stopGeofencingAsync");
}

export async function hasStartedGeofencingAsync(_taskName: string): Promise<boolean> {
	throw noBackground("hasStartedGeofencingAsync");
}
