/// <reference types="bun" />
import { expect, test } from "bun:test";
import { makeHike, type Point } from "./hike.ts";
import { toPublish, withoutEnds } from "./publish.ts";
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

test("the website reads what the app sends, and nothing else", () => {
	const sent = JSON.parse(JSON.stringify(toPublish(hike)));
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
		{ ...sent, photos: [{ ...sent.photos[0], name: "../../secret" }] },
	]) {
		expect(readHike(wrong)).toBeUndefined();
	}
	expect(readHike({ ...sent, more: "<script>" })).toEqual(sent);
});
