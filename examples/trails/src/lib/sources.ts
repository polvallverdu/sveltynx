import {
	Accuracy,
	ActivityType,
	type LocationObject,
	startLocationUpdatesAsync,
	stopLocationUpdatesAsync,
	watchPositionAsync,
} from "@sveltynx/location";
import { device } from "sveltynx/device";
import type { Point } from "./hike.ts";
import { addPlaces, type Place, SPEED } from "./recording.ts";
import loop from "./samples/routes/collserola.json";

/** Where a recording gets its places from: the phone's GPS, or a made-up walk. */
export interface Source {
	/** `walked` is how many seconds were recorded before. A made-up walk calls `arrived` at its end. */
	start(walked: number, arrived: () => void): Promise<void>;
	stop(): Promise<void>;
}

/** The task in `src/tasks.ts` that records with the app closed. */
export const RECORD = "record";

/** Meters. A place that may be further off than this would draw the route through the houses. */
const GOOD_ENOUGH = 30;

export const placesOf = (locations: readonly LocationObject[]): Place[] =>
	locations
		.filter(({ coords }) => (coords.accuracy ?? 0) <= GOOD_ENOUGH)
		.map(({ coords: { latitude, longitude, altitude }, timestamp }) => ({
			latitude,
			longitude,
			elevation: altitude ?? 0,
			time: timestamp,
		}));

const OPTIONS = { accuracy: Accuracy.BestForNavigation, timeInterval: 3000, distanceInterval: 0 };

const phone: Source = {
	start: () =>
		startLocationUpdatesAsync(RECORD, {
			...OPTIONS,
			// iPhones tell every second otherwise.
			deferredUpdatesInterval: 3000,
			activityType: ActivityType.Fitness,
			showsBackgroundLocationIndicator: true,
			// Android keeps the app running with this notification, so the location may be asked for
			// "while using the app", and not always.
			foregroundService: {
				notificationTitle: "Recording your hike",
				notificationBody: "Tap to see your route",
				notificationColor: "#ffcb05",
			},
		}),
	stop: () => stopLocationUpdatesAsync(RECORD),
};

/** A browser tells where it is for as long as the page is open. */
let watch: { remove(): void } | undefined;
const browser: Source = {
	async start() {
		watch = await watchPositionAsync(OPTIONS, (location) => void addPlaces(placesOf([location])));
	},
	async stop() {
		watch?.remove();
	},
};

export const gps = device.platform === "web" ? browser : phone;

const route = loop as Point[];
let steps: ReturnType<typeof setInterval> | undefined;

/** Walks a loop above Barcelona that nobody walked, sixty times as fast, to try the app at a desk. */
export const simulation: Source = {
	async start(walked, arrived) {
		const began = Date.now();
		const step = async () => {
			const time = Date.now();
			const seconds = walked + ((time - began) / 1000) * SPEED;
			const next = route.findIndex((point) => point[3] > seconds);
			const [to, from] = [route.at(next), route.at(next - 1)] as [Point, Point];
			const part = next > 0 ? (seconds - from[3]) / (to[3] - from[3]) : 1;
			const between = (index: 0 | 1 | 2) => from[index] + (to[index] - from[index]) * part;
			const [latitude, longitude, elevation] =
				next < 0 ? to : ([between(0), between(1), between(2)] as const);
			if (next < 0) clearInterval(steps);
			await addPlaces([{ latitude, longitude, elevation, time }]);
			if (next < 0) arrived();
		};
		steps = setInterval(() => void step(), 500);
	},
	async stop() {
		clearInterval(steps);
	},
};
