import { type Hike, makeHike, metersBetween, type Photo, type Point, walkOf } from "./hike.ts";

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

/** Meters at the start and at the end that can be left out, as many hikes start at home. */
export const HIDDEN = 300;

/**
 * The hike without its first and last meters, and without the photos taken there. This happens before
 * anything is sent, so the website never knows. Nothing is left of a hike that is too short.
 */
export function withoutEnds(hike: Hike, hidden = HIDDEN): Hike | undefined {
	const walked = walkOf(hike.points);
	const total = walked.at(-1)?.meters ?? 0;
	const isKept = (_: Point, index: number) => {
		const meters = walked[index]?.meters ?? 0;
		return meters >= hidden && meters <= total - hidden;
	};
	const kept = hike.points.filter(isKept);
	const left = hike.points.filter((point, index) => !isKept(point, index));
	const [first] = kept;
	if (!first || kept.length < 2) return undefined;
	const nearest = ({ latitude, longitude }: Photo, points: Point[]) =>
		Math.min(...points.map((point) => metersBetween([latitude, longitude, 0, 0], point)));
	return makeHike(
		{
			...hike,
			startedAt: hike.startedAt + first[3] * 1000,
			photos: hike.photos.filter((photo) => nearest(photo, kept) < nearest(photo, left)),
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
