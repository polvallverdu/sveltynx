import { type Hike, makeHike, metersBetween, type Point } from "./hike.ts";

/** What the website gets of a hike. Its voice notes stay on the phone. */
export type PublishedHike = Pick<
	Hike,
	"title" | "startedAt" | "simulated" | "meters" | "ascent" | "points" | "photos"
>;

/** Where a hike is on the website. Only who has the `key` can change it or take it down. */
export interface Published {
	url: string;
	id: string;
	key: string;
	/** Whether its page leaves out the start and the end. */
	hidesEnds: boolean;
	/** When the page goes away by itself, in milliseconds. */
	until: number;
}

/** Whether the page is still there, as far as the phone can tell. */
export const isOnline = (published: Published | undefined, now = Date.now()) =>
	published !== undefined && published.until > now;

/** What a page can have, and for how many days it is there. The app says so, and the server insists. */
export const DAYS = 30;
export const MOST_PHOTOS = 20;
export const MOST_POINTS = 2000;
/**
 * Pixels of a photo's longer side. A phone keeps every picture of a page in memory as it is, at 4 bytes a
 * pixel, and Android gives an app about 150 MB for them. Twenty of these take 74 MB.
 */
export const PHOTO_SIZE = 1280;
export const LONGEST_TITLE = 200;

/** Why someone reports a page. */
export const REASONS = [
	{ value: "private", label: "It shows someone's home or private life" },
	{ value: "harmful", label: "It is offensive or against the law" },
	{ value: "spam", label: "It is advertising, or not a hike" },
] as const;
export type Reason = (typeof REASONS)[number]["value"];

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

/** Leaves out points at equal distances. A line on a map looks the same with a few of 10,000. */
function thin(points: readonly Point[], most: number): Point[] {
	const step = (points.length - 1) / (most - 1);
	if (step <= 1) return [...points];
	return Array.from({ length: most }, (_, index) => points[Math.round(index * step)] as Point);
}

/** The numbers are those of the whole route, as the journal has them. */
export const toPublish = (hike: Hike): PublishedHike => ({
	title: hike.title.slice(0, LONGEST_TITLE),
	startedAt: hike.startedAt,
	simulated: hike.simulated,
	meters: hike.meters,
	ascent: hike.ascent,
	// Five digits are a meter.
	points: thin(hike.points, MOST_POINTS).map(([latitude, longitude, elevation, seconds]) => [
		Number(latitude.toFixed(5)),
		Number(longitude.toFixed(5)),
		Math.round(elevation),
		Math.round(seconds),
	]),
	photos: hike.photos.slice(0, MOST_PHOTOS),
});
