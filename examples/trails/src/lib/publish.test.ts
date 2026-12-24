/// <reference types="bun" />
import { expect, test } from "bun:test";
import { makeHike, metersBetween, type Point } from "./hike.ts";
import { MOST_POINTS, toPublish, withoutEnds } from "./publish.ts";
import { readHike } from "./server/read-hike.ts";

// A step of 11 meters each 10 seconds, 1.1 km in all.
const points = Array.from(
	{ length: 101 },
	(_, step): Point => [41 + step / 10_000, 2, 100, step * 10],
);
const photo = (name: string, step: number) => ({
	name,
	caption: "",
	latitude: 41 + step / 10_000,
	longitude: 2,
});
const hike = makeHike(
	{
		id: "a",
		title: "Home and back",
		startedAt: 1_000_000,
		simulated: false,
		photos: [photo("door", 2), photo("view", 50)],
	},
	points,
);

test("the start and the end stay on the phone", () => {
	const shown = withoutEnds(hike, 300);
	expect(shown?.points[0]?.[0]).toBeCloseTo(41.0027, 4);
	expect(shown?.points.at(-1)?.[0]).toBeCloseTo(41.0073, 4);
	expect(shown?.photos.map(({ name }) => name)).toEqual(["view"]);
	// It starts anew there, so the numbers do not tell what is missing.
	expect(shown?.points[0]?.[3]).toBe(0);
	expect(shown?.startedAt).toBe(1_270_000);
	expect(shown?.meters).toBeLessThan(550);
	expect(withoutEnds(hike, 600)).toBeUndefined();
});

test("a wait at the door, and passing it again, do not show where it is", () => {
	const door: Point = [41, 2, 100, 0];
	// 100 times 11 meters to and fro, which is more than what is left out.
	const wait = Array.from(
		{ length: 100 },
		(_, step): Point => [41 + (step % 2) / 10_000, 2, 100, step * 10],
	);
	const later = (more: number) =>
		points.map(([a, b, c, seconds]): Point => [a, b, c, seconds + more]);
	const back = (more: number) =>
		points.map((_, step): Point => [41 + (100 - step) / 10_000, 2, 100, step * 10 + more]);
	const all = [...wait, ...later(1000), ...back(2010), ...later(3020), ...back(4030)];
	const shown = withoutEnds(makeHike({ ...hike }, all), 300);
	expect(shown?.points.length).toBeGreaterThan(200);
	for (const point of shown?.points ?? []) {
		expect(metersBetween(point, door)).toBeGreaterThanOrEqual(300);
	}
});

test("the website reads what the app sends, and nothing else", () => {
	const named = hike.photos.map((one, index) => ({ ...one, name: `photo-${index + 1}.jpg` }));
	const sent = JSON.parse(JSON.stringify(toPublish({ ...hike, photos: named })));
	expect(readHike(sent)).toEqual(sent);
	for (const wrong of [
		null,
		{ ...sent, title: 7 },
		{ ...sent, points: [] },
		{
			...sent,
			points: [
				[1, 2, 3],
				[1, 2, 3],
			],
		},
		{ ...sent, points: [...sent.points, [999, 2, 3, 4]] },
		{ ...sent, meters: "far" },
		{ ...sent, photos: [{ ...sent.photos[0], name: "../../secret" }] },
		{ ...sent, photos: [{ ...sent.photos[0], name: "hike.json" }] },
		{ ...sent, photos: [{ ...sent.photos[0], name: "constructor" }] },
		{ ...sent, photos: [sent.photos[0], sent.photos[0]] },
	]) {
		expect(readHike(wrong)).toBeUndefined();
	}
	expect(readHike({ ...sent, more: "<script>" })).toEqual(sent);
});

test("a hike of ten hours fits a page, from its first point to its last", () => {
	const long = Array.from(
		{ length: 12_000 },
		(_, step): Point => [41 + step / 100_000, 2, 100 + (step % 700), step * 3],
	);
	const whole = makeHike({ ...hike, photos: [] }, long);
	const sent = toPublish(whole);
	expect(sent.points).toHaveLength(MOST_POINTS);
	expect(sent.points[0]).toEqual([41, 2, 100, 0]);
	expect(sent.points.at(-1)?.[3]).toBe(11_999 * 3);
	expect([sent.meters, sent.ascent]).toEqual([whole.meters, whole.ascent]);
	expect(JSON.stringify(sent).length).toBeLessThan(80_000);
	expect(readHike(sent)).toEqual(sent);
});
