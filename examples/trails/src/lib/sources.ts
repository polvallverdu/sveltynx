import { Accuracy, watchPositionAsync } from "@sveltynx/location";
import type { Point } from "./hike.ts";
import loop from "./samples/routes/collserola.json";

export type Place = [latitude: number, longitude: number, elevation: number];

/** Where a recording gets its places from: the phone's GPS, or a made-up walk. */
export interface Source {
	/** How many seconds of the hike pass in a second. */
	speed: number;
	/** Starts telling places. `walked` is how many seconds were recorded before. */
	start(onplace: (place: Place) => void, walked: number): Promise<{ stop(): void }>;
}

/** Meters. A place that may be further off than this would draw the route through the houses. */
const GOOD_ENOUGH = 30;

export const gps: Source = {
	speed: 1,
	async start(onplace) {
		const options = {
			accuracy: Accuracy.BestForNavigation,
			distanceInterval: 5,
			timeInterval: 2000,
		};
		const watch = await watchPositionAsync(options, ({ coords }) => {
			if ((coords.accuracy ?? 0) > GOOD_ENOUGH) return;
			onplace([coords.latitude, coords.longitude, coords.altitude ?? 0]);
		});
		return { stop: () => watch.remove() };
	},
};

const route = loop as Point[];

/** Walks a loop above Barcelona that nobody walked, sixty times as fast, to try the app at a desk. */
export const simulation: Source = {
	speed: 60,
	async start(onplace, walked) {
		const began = Date.now();
		const step = () => {
			const seconds = walked + ((Date.now() - began) / 1000) * simulation.speed;
			const next = route.findIndex((point) => point[3] > seconds);
			const [to, from] = [route.at(next), route.at(next - 1)] as [Point, Point];
			const part = next > 0 ? (seconds - from[3]) / (to[3] - from[3]) : 1;
			const between = (index: 0 | 1 | 2) => from[index] + (to[index] - from[index]) * part;
			onplace(next < 0 ? [to[0], to[1], to[2]] : [between(0), between(1), between(2)]);
			if (next < 0) clearInterval(timer);
		};
		const timer = setInterval(step, 400);
		return { stop: () => clearInterval(timer) };
	},
};
