import { type Hike, makeHike, metersBetween, type Point } from "./hike.ts";

/** What the website gets of a hike. Its voice notes stay on the phone. */
export type PublishedHike = Pick<Hike, "title" | "startedAt" | "simulated" | "points" | "photos">;

/** Where a hike is on the website. Only who has the `key` can change it or take it down. */
export interface Published {
	url: string;
	id: string;
	key: string;
	/** Whether its page leaves out the start and the end. */
	hidesEnds: boolean;
}

/** Meters around the start and the end that can be left out, as many hikes start at home. */
export const HIDDEN = 300;

/**
 * The hike without what is near its start or its end, photos too. This happens before anything is sent,
 * so the website never knows. It is as the crow flies: a phone that waits at the door "walks" hundreds of
 * meters there by the noise of GPS alone. Nothing is left of a hike that stays near.
 */
export function withoutEnds(hike: Hike, hidden = HIDDEN): Hike | undefined {
	const [start] = hike.points;
	const end = hike.points.at(-1);
	if (!start || !end) return undefined;
	const isFar = (point: Point) =>
		metersBetween(point, start) >= hidden && metersBetween(point, end) >= hidden;
	const kept = hike.points.filter(isFar);
	const [first] = kept;
	if (!first || kept.length < 2) return undefined;
	return makeHike(
		{
			...hike,
			startedAt: hike.startedAt + first[3] * 1000,
			photos: hike.photos.filter(({ latitude, longitude }) => isFar([latitude, longitude, 0, 0])),
		},
		kept.map(([latitude, longitude, elevation, seconds]) => [
			latitude,
			longitude,
			elevation,
			seconds - first[3],
		]),
	);
}

export const toPublish = ({
	title,
	startedAt,
	simulated,
	points,
	photos,
}: Hike): PublishedHike => ({
	title,
	startedAt,
	simulated,
	// Five digits are a meter.
	points: points.map(([latitude, longitude, elevation, seconds]) => [
		Number(latitude.toFixed(5)),
		Number(longitude.toFixed(5)),
		Math.round(elevation),
		Math.round(seconds),
	]),
	photos,
});
