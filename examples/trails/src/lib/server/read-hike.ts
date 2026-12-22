import type { Photo, Point } from "../hike.ts";
import type { PublishedHike } from "../publish.ts";

const MOST_POINTS = 50_000;
const MOST_PHOTOS = 20;

const isNumber = (value: unknown, least: number, most: number): value is number =>
	typeof value === "number" && value >= least && value <= most;
const isText = (value: unknown, longest: number): value is string =>
	typeof value === "string" && value.length <= longest;

const isPoint = (value: unknown): value is Point =>
	Array.isArray(value) &&
	value.length === 4 &&
	isNumber(value[0], -90, 90) &&
	isNumber(value[1], -180, 180) &&
	isNumber(value[2], -1000, 10_000) &&
	isNumber(value[3], 0, 1e7);

function isPhoto(value: unknown): value is Photo {
	const { name, caption, latitude, longitude } = (value ?? {}) as Partial<Photo>;
	return (
		isText(name, 80) &&
		/^[\w-]+(\.\w+)?$/.test(name) &&
		isText(caption, 300) &&
		isNumber(latitude, -90, 90) &&
		isNumber(longitude, -180, 180)
	);
}

/** Anyone can send anything to a website, so this takes over only what a hike has. */
export function readHike(value: unknown): PublishedHike | undefined {
	const { title, startedAt, simulated, points, photos } = (value ?? {}) as Partial<PublishedHike>;
	if (!isText(title, 200) || !isNumber(startedAt, 0, 1e14)) return undefined;
	if (!Array.isArray(points) || points.length < 2 || points.length > MOST_POINTS) return undefined;
	if (!Array.isArray(photos) || photos.length > MOST_PHOTOS) return undefined;
	if (!points.every(isPoint) || !photos.every(isPhoto)) return undefined;
	return {
		title,
		startedAt,
		simulated: simulated === true,
		points,
		photos: photos.map(({ name, caption, latitude, longitude }) => ({
			name,
			caption,
			latitude,
			longitude,
		})),
	};
}
