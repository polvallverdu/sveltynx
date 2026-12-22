/// <reference types="bun" />
import { expect, test } from "bun:test";
import { distancesOf, makeHike, type Point, pointAt, walkOf, weeksOf } from "./hike.ts";

const ascentOf = (points: Point[]) => walkOf(points).at(-1)?.ascent;

// A tenth of a degree of latitude is 11.1 km anywhere.
const north: Point[] = [
	[41, 2, 100, 0],
	[41.1, 2, 300, 3600],
	[41.2, 2, 200, 7200],
];

test("distances add up along the way", () => {
	const along = distancesOf(north);
	expect(along[0]).toBe(0);
	expect(along[1]).toBeCloseTo(11119.5, 0);
	expect(along[2]).toBeCloseTo(22239, 0);
});

test("a climb leaves out what goes down, and the noise of GPS", () => {
	expect(ascentOf(north)).toBe(200);
	const noise = [10, 12, 9, 11, 13, 10].map((elevation): Point => [41, 2, elevation, 0]);
	expect(ascentOf(noise)).toBe(0);
	// Slow climbs of less than that at a time still count.
	const slow = [0, 2, 4, 6, 8, 10, 12].map((elevation): Point => [41, 2, elevation, 0]);
	expect(ascentOf(slow)).toBe(12);
});

test("what nobody can walk does not count", () => {
	const paused: Point[] = [
		[41, 2, 0, 0],
		[41.0001, 2, 0, 10],
		// A bus, while the recording was paused.
		[41.1, 2, 0, 11],
		[41.1001, 2, 0, 21],
	];
	expect(distancesOf(paused).at(-1)).toBeCloseTo(22.2, 0);
});

test("a place between two points", () => {
	const along = distancesOf(north);
	expect(pointAt(north, along, (along[1] ?? 0) / 2)[2]).toBeCloseTo(200, 6);
	expect(pointAt(north, along, -5)).toEqual([41, 2, 100, 0]);
	expect(pointAt(north, along, 1e9)[0]).toBeCloseTo(41.2, 6);
});

test("weeks count back from now", () => {
	const day = 24 * 60 * 60 * 1000;
	const about = { id: "a", title: "", simulated: false };
	const hikes = [1, 6, 8, 100].map((days) =>
		makeHike({ ...about, startedAt: 200 * day - days * day }, north),
	);
	const one = hikes[0]?.meters ?? 0;
	expect(weeksOf(hikes, 3, 200 * day)).toEqual([0, one, 2 * one]);
});
