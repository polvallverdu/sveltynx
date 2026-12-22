import type { Published } from "./publish.ts";

/** Latitude, longitude, meters above the sea, and seconds since the start without the pauses. */
export type Point = [latitude: number, longitude: number, elevation: number, seconds: number];

export interface Photo {
	/** A picture in `samples/photos`, or a file that `files.ts` keeps. */
	name: string;
	caption: string;
	latitude: number;
	longitude: number;
}

export interface VoiceNote {
	/** A file that `files.ts` keeps. */
	name: string;
	seconds: number;
	latitude: number;
	longitude: number;
}

/** What the journal needs of a hike. */
export interface HikeSummary {
	id: string;
	title: string;
	/** Milliseconds, as `Date.now()` gives them. */
	startedAt: number;
	seconds: number;
	meters: number;
	ascent: number;
	/** Elevations at equal distances along the way, for the small picture of the climb. */
	profile: number[];
	cover: string | null;
	/** Recorded with "Simulate a hike", so nobody walked it. */
	simulated: boolean;
}

export interface Hike extends HikeSummary {
	points: Point[];
	photos: Photo[];
	notes: VoiceNote[];
	/** Where it is on the website, if it is. */
	published?: Published | undefined;
}

const EARTH_RADIUS = 6_371_000;
const RADIANS = Math.PI / 180;
/** A height from GPS moves up and down by itself. A climb counts once it is higher than this. */
const REAL_CLIMB = 5;
/**
 * Meters in a second. What is faster was not walked: the GPS jumped, or the hiker paused and went on
 * somewhere else.
 */
const FASTEST = 8;

export function metersBetween([lat1, lng1]: Point, [lat2, lng2]: Point): number {
	const x = (lng2 - lng1) * RADIANS * Math.cos(((lat1 + lat2) / 2) * RADIANS);
	const y = (lat2 - lat1) * RADIANS;
	return Math.hypot(x, y) * EARTH_RADIUS;
}

/** How far and how high a walk is after some of its points. */
export interface Walked {
	meters: number;
	ascent: number;
	/** The lowest elevation since the last climb that counted. */
	low: number;
}

/** Goes on from one point to the next. A recording does this as the points come. */
export function walk({ meters, ascent, low }: Walked, from: Point, to: Point): Walked {
	const step = metersBetween(from, to);
	const [, , elevation] = to;
	const climbed = elevation - low >= REAL_CLIMB;
	return {
		meters: step <= (to[3] - from[3]) * FASTEST ? meters + step : meters,
		ascent: climbed ? ascent + elevation - low : ascent,
		low: climbed ? elevation : Math.min(low, elevation),
	};
}

/** What was walked up to each of the points. */
export function walkOf(points: readonly Point[]): Walked[] {
	let walked: Walked = { meters: 0, ascent: 0, low: points[0]?.[2] ?? 0 };
	return points.map((point, index) => {
		const before = points[index - 1];
		if (before) walked = walk(walked, before, point);
		return walked;
	});
}

/** How far along the way each point is, in meters. */
export const distancesOf = (points: readonly Point[]): number[] =>
	walkOf(points).map(({ meters }) => meters);

/** The point at this many meters along the way, between the two that were recorded around it. */
export function pointAt(points: readonly Point[], along: readonly number[], meters: number): Point {
	const found = along.findIndex((distance) => distance >= meters);
	const next = Math.max(1, found < 0 ? points.length - 1 : found);
	const [a, b] = [points[next - 1], points[next] ?? points[next - 1]] as [Point, Point];
	const [from, to] = [along[next - 1] ?? 0, along[next] ?? 0];
	const part = to > from ? Math.min(1, Math.max(0, (meters - from) / (to - from))) : 0;
	return a.map((value, index) => value + ((b[index] ?? value) - value) * part) as Point;
}

export function profileOf(points: readonly Point[], steps = 48): number[] {
	if (points.length < 2) return [];
	const along = distancesOf(points);
	const total = along.at(-1) ?? 0;
	return Array.from({ length: steps + 1 }, (_, step) =>
		Math.round(pointAt(points, along, (total * step) / steps)[2]),
	);
}

/** Puts a hike together from what was recorded. */
export function makeHike(
	about: Pick<Hike, "id" | "title" | "startedAt" | "simulated"> & {
		photos?: Photo[];
		notes?: VoiceNote[];
	},
	points: Point[],
): Hike {
	const { photos = [], notes = [] } = about;
	const walked = walkOf(points).at(-1);
	return {
		...about,
		points,
		photos,
		notes,
		cover: photos[0]?.name ?? null,
		seconds: points.at(-1)?.[3] ?? 0,
		meters: Math.round(walked?.meters ?? 0),
		ascent: Math.round(walked?.ascent ?? 0),
		profile: profileOf(points),
	};
}

const DAY = 24 * 60 * 60 * 1000;

/** The meters walked in each of the last weeks, the oldest first. The last one ends now. */
export function weeksOf(hikes: readonly HikeSummary[], count = 8, now = Date.now()): number[] {
	const weeks = Array<number>(count).fill(0);
	for (const { startedAt, meters } of hikes) {
		const ago = Math.floor((now - startedAt) / (7 * DAY));
		if (ago >= 0 && ago < count) weeks[count - 1 - ago] = (weeks[count - 1 - ago] ?? 0) + meters;
	}
	return weeks;
}
