import type { PermissionResponse } from "sveltynx/module";

/** How exact a position has to be. More takes more of the battery. */
export enum LocationAccuracy {
	/** About 3 kilometers. */
	Lowest = 1,
	/** About a kilometer. */
	Low = 2,
	/** About 100 meters. */
	Balanced = 3,
	/** About 10 meters. */
	High = 4,
	Highest = 5,
	BestForNavigation = 6,
}

export type LocationOptions = {
	/** The default is `Balanced`. */
	accuracy?: LocationAccuracy;
	/**
	 * Expo can open a dialog of Google Play Services to turn the location on. Here nothing opens by
	 * itself: call `enableNetworkProviderAsync`.
	 */
	mayShowUserSettingsDialog?: boolean;
	/** The least time between two positions, in milliseconds. Android only. */
	timeInterval?: number;
	/** How far the phone has to move for a new position, in meters. */
	distanceInterval?: number;
};

export type LocationLastKnownOptions = {
	/** How old it can be, in milliseconds. */
	maxAge?: number;
	/** How wrong it can be, in meters. */
	requiredAccuracy?: number;
};

export type LocationObject = {
	coords: LocationObjectCoords;
	/** Milliseconds since 1970. */
	timestamp: number;
	/** Whether an app made it up. */
	mocked?: boolean;
};

export type LocationObjectCoords = {
	latitude: number;
	longitude: number;
	altitude: number | null;
	/** In meters, as is `altitudeAccuracy`. */
	accuracy: number | null;
	altitudeAccuracy: number | null;
	/** Where the phone moves to, in degrees from the north. */
	heading: number | null;
	/** Meters per second. */
	speed: number | null;
};

export type LocationCallback = (location: LocationObject) => unknown;
export type LocationErrorCallback = (reason: string) => void;

export type LocationProviderStatus = {
	locationServicesEnabled: boolean;
	/** Always false: the app gets no positions while it is in the background. */
	backgroundModeEnabled: boolean;
	/** Android only, as the other two. */
	gpsAvailable?: boolean;
	networkAvailable?: boolean;
	passiveAvailable?: boolean;
};

export type LocationHeadingObject = {
	/** Degrees from the North Pole, or -1 if the phone does not know where it is. */
	trueHeading: number;
	/** Degrees from the magnetic north. */
	magHeading: number;
	/** From 0, not known, to 3, good. */
	accuracy: number;
};
export type LocationHeadingCallback = (heading: LocationHeadingObject) => unknown;

export type LocationGeocodedLocation = {
	latitude: number;
	longitude: number;
	/** Available on iOS and macOS, as is `accuracy`. */
	altitude?: number;
	accuracy?: number;
};

export type LocationGeocodedAddress = {
	city: string | null;
	district: string | null;
	streetNumber: string | null;
	street: string | null;
	region: string | null;
	subregion: string | null;
	country: string | null;
	postalCode: string | null;
	name: string | null;
	isoCountryCode: string | null;
	/** Available on iOS and macOS. */
	timezone: string | null;
	/** Android only. */
	formattedAddress: string | null;
};

export type LocationSubscription = { remove: () => void };

export type PermissionDetailsLocationIOS = {
	scope: "whenInUse" | "always" | "none";
	/** `reduced` if the user gave only an approximate place. */
	accuracy: "full" | "reduced";
};
export type PermissionDetailsLocationAndroid = {
	/** `coarse` if the user gave only an approximate place. */
	accuracy: "fine" | "coarse" | "none";
};
export type LocationPermissionResponse = PermissionResponse & {
	ios?: PermissionDetailsLocationIOS;
	android?: PermissionDetailsLocationAndroid;
	macos?: Pick<PermissionDetailsLocationIOS, "accuracy"> & { scope: "always" | "none" };
};

/** How sure the phone is. */
export enum MotionActivityConfidence {
	Low = 0,
	Medium = 1,
	High = 2,
}

/** What the user is doing. */
export enum MotionActivityType {
	/** In a car, a bus or a train. */
	Automotive = "automotive",
	Cycling = "cycling",
	Running = "running",
	Walking = "walking",
	/** The phone does not move. */
	Stationary = "stationary",
	Unknown = "unknown",
}

export type MotionActivityState = {
	detected: boolean;
	/** `Low` when it is not detected. On iOS all that is detected has the same one. */
	confidence: MotionActivityConfidence;
};

export type MotionActivityObject = {
	activities: Record<MotionActivityType, MotionActivityState>;
	/** In milliseconds since 1970. */
	timestamp: number;
};

export type MotionActivityOptions = {
	/** How many milliseconds to wait. Without it, it waits until the phone tells something. */
	timeout?: number;
};

export type MotionActivityCallback = (activity: MotionActivityObject) => unknown;

/** What iOS uses to save power while it follows the phone. */
export enum LocationActivityType {
	Other = 1,
	AutomotiveNavigation = 2,
	Fitness = 3,
	OtherNavigation = 4,
	Airborne = 5,
}

export enum LocationGeofencingEventType {
	Enter = 1,
	Exit = 2,
}

export enum LocationGeofencingRegionState {
	Unknown = 0,
	Inside = 1,
	Outside = 2,
}

/** Options of `startLocationUpdatesAsync`. Its task gets `{ locations: LocationObject[] }`. */
export type LocationTaskOptions = LocationOptions & {
	/** @platform ios */
	showsBackgroundLocationIndicator?: boolean;
	/** Meters before iOS sends the positions it kept. @platform ios */
	deferredUpdatesDistance?: number;
	deferredUpdatesTimeout?: number;
	/** Milliseconds between deliveries of the positions kept meanwhile. */
	deferredUpdatesInterval?: number;
	/** @platform ios */
	activityType?: LocationActivityType;
	/** @platform ios */
	pausesUpdatesAutomatically?: boolean;
	/**
	 * Android keeps the app running, with this notification, so positions come as often as asked.
	 * Without it Android gives a few positions an hour in the background. @platform android
	 */
	foregroundService?: LocationTaskServiceOptions;
};

export type LocationTaskServiceOptions = {
	notificationTitle: string;
	notificationBody: string;
	/** Such as `#4630EB`. */
	notificationColor?: string;
	/** Whether swiping the app away stops the service. */
	killServiceOnDestroy?: boolean;
};

/** A circle that `startGeofencingAsync` watches. Its task gets `{ eventType, region }`. */
export type LocationRegion = {
	identifier?: string;
	latitude: number;
	longitude: number;
	/** In meters. */
	radius: number;
	notifyOnEnter?: boolean;
	notifyOnExit?: boolean;
	state?: LocationGeofencingRegionState;
};
