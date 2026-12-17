import { expect, test } from "bun:test";
import { around, isInside, nameCode, place, Sightings } from "../src/codes.js";

test("tells of a code once, and again after a second out of sight", () => {
	const sightings = new Sightings();
	const code = { type: "qr", data: "a" };
	expect(sightings.isNew(code, 0)).toBe(true);
	for (let now = 33; now < 5000; now += 33) expect(sightings.isNew(code, now)).toBe(false);
	// A frame that was not sharp.
	expect(sightings.isNew(code, 5900)).toBe(false);
	expect(sightings.isNew(code, 7000)).toBe(true);
	expect(sightings.isNew({ type: "qr", data: "b" }, 7000)).toBe(true);
	expect(sightings.isNew({ type: "aztec", data: "a" }, 7000)).toBe(true);
});

test("names UPC-A codes the same for every reader", () => {
	expect(nameCode("ean13", "0036000291452", ["ean13", "upc_a"])).toEqual({
		type: "upc_a",
		data: "036000291452",
	});
	expect(nameCode("ean13", "0036000291452", ["ean13"])?.type).toBe("ean13");
	expect(nameCode("upc_a", "036000291452", ["ean13"])).toEqual({
		type: "ean13",
		data: "0036000291452",
	});
	expect(nameCode("upc_a", "036000291452", ["qr"])).toBeNull();
	expect(nameCode("ean13", "4006381333931", ["upc_a"])).toBeNull();
	expect(nameCode("itf14", "123456", ["itf14"])).toBeNull();
});

test("finds a point of the picture in a view that it fills", () => {
	const picture = { width: 1280, height: 720 };
	const view = { width: 300, height: 300 };
	expect(place({ x: 640, y: 360 }, picture, view, false)).toEqual({ x: 150, y: 150 });
	expect(place({ x: 640, y: 0 }, picture, view, false)).toEqual({ x: 150, y: 0 });
	// 360 pixels on each side of the middle are in sight.
	expect(place({ x: 280, y: 360 }, picture, view, false).x).toBeCloseTo(0);
	expect(place({ x: 280, y: 360 }, picture, view, true).x).toBeCloseTo(300);
	expect(isInside(around([place({ x: 200, y: 360 }, picture, view, false)]), view)).toBe(false);
});

test("puts a box around the corners", () => {
	const corners = [
		{ x: 10, y: 4 },
		{ x: 30, y: 8 },
		{ x: 26, y: 28 },
	];
	expect(around(corners)).toEqual({ origin: { x: 10, y: 4 }, size: { width: 20, height: 24 } });
	expect(around([])).toEqual({ origin: { x: 0, y: 0 }, size: { width: 0, height: 0 } });
});
