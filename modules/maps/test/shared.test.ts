import { describe, expect, test } from "bun:test";
import {
	circleRing,
	clicked,
	DEFAULT_STYLES,
	fitted,
	isDarkScheme,
	lineSender,
	listenedEvents,
	nativeProps,
	sameCamera,
	styleFor,
	withIds,
} from "../src/shared.ts";
import type { MapViewProps, Marker, Polygon } from "../src/types.ts";
import { readStyle } from "../src/web/maplibre.ts";

describe("lists", () => {
	test("things without an id get one from their place", () => {
		expect(withIds([{ id: "a" }, {}], "marker").map((item) => item.id)).toEqual(["a", "marker-1"]);
		expect(withIds(undefined, "marker")).toEqual([]);
	});

	test("markers and annotations go together, each with its kind", () => {
		const props = {
			markers: [{ coordinates: { latitude: 1, longitude: 2 } }],
			annotations: [{ id: "x", coordinates: { latitude: 3, longitude: 4 } }],
		};
		const markers = JSON.parse(nativeProps.markers(props));
		expect(markers.map((one: { kind: string; id: string }) => `${one.kind}:${one.id}`)).toEqual([
			"marker:marker-0",
			"annotation:x",
		]);
		expect(nativeProps.camera(props)).toBeNull();
	});

	test("a marker that moves does not make the map fit its route again", () => {
		const read: string[] = [];
		const props = new Proxy({} as MapViewProps, {
			get: (_, name) => void read.push(String(name)),
		});
		nativeProps.markers(props);
		expect(read).toEqual(["markers", "annotations"]);
		read.length = 0;
		nativeProps.camera(props, { width: 100, height: 100 });
		expect(read).toEqual(["cameraPosition", "contentPadding"]);
	});

	test("a tap calls the handler with the page's own object", () => {
		const marker: Marker = { coordinates: { latitude: 1, longitude: 1 }, title: "one" };
		const polygon: Polygon = { id: "park", coordinates: [] };
		const got: unknown[] = [];
		const props = {
			markers: [marker],
			polygons: [polygon],
			onmarkerclick: (one: Marker) => got.push(one),
			onpolygonclick: (one: Polygon) => got.push(one),
		};
		clicked(props, { kind: "marker", id: "marker-0" });
		clicked(props, { kind: "polygon", id: "park" });
		clicked(props, { kind: "polygon", id: "nothing" });
		expect(got).toEqual([marker, polygon]);
	});

	test("only listened events cross", () => {
		expect(listenedEvents({ onmapclick: () => {}, oncameramove: () => {} })).toBe(
			"mapclick,cameramove",
		);
	});
});

describe("style", () => {
	test("the app's scheme, unless the map has its own", () => {
		expect(isDarkScheme(undefined, true)).toBe(true);
		expect(isDarkScheme("FOLLOW_SYSTEM", false)).toBe(false);
		expect(isDarkScheme("LIGHT", true)).toBe(false);
		expect(isDarkScheme("DARK", false)).toBe(true);
	});

	test("OpenFreeMap without a style, the app's style with one", () => {
		expect(styleFor(undefined, true)).toBe(DEFAULT_STYLES.dark);
		expect(styleFor("https://my.tiles/style.json", true)).toBe("https://my.tiles/style.json");
		expect(styleFor({ light: "l", dark: "d" }, false)).toBe("l");
	});
});

describe("geometry", () => {
	test("a circle's ring is closed and its points are the radius away", () => {
		const center = { latitude: 41.39, longitude: 2.17 };
		const ring = circleRing(center, 500, 32);
		expect(ring).toHaveLength(33);
		expect(ring[0]?.[0]).toBeCloseTo(ring[32]?.[0] ?? 0, 9);
		for (const [lng, lat] of ring) {
			// Haversine distance from the center.
			const r = Math.PI / 180;
			const a =
				Math.sin(((lat - center.latitude) * r) / 2) ** 2 +
				Math.cos(center.latitude * r) *
					Math.cos(lat * r) *
					Math.sin(((lng - center.longitude) * r) / 2) ** 2;
			expect(2 * 6_371_008.8 * Math.asin(Math.sqrt(a))).toBeCloseTo(500, 3);
		}
	});

	test("the same camera again does not move the map", () => {
		expect(sameCamera({ zoom: 3 }, { zoom: 3 })).toBe(true);
		expect(sameCamera({ zoom: 3 }, { zoom: 4 })).toBe(false);
		expect(sameCamera(undefined, undefined)).toBe(true);
	});
});

describe("a camera that fits a route", () => {
	const route = [
		{ latitude: 41.59, longitude: 1.81 },
		{ latitude: 41.61, longitude: 1.84 },
	];
	const size = { width: 400, height: 300 };

	test("shows all of it, in the middle", () => {
		const camera = fitted({ fit: route }, size);
		expect(camera?.coordinates?.longitude).toBeCloseTo(1.825, 6);
		expect(camera?.coordinates?.latitude).toBeCloseTo(41.6, 4);
		// 0.03 degrees of longitude in 336 points: 256 * 2^zoom * 0.03 / 360 = 336, if the width decides.
		const byWidth = Math.log2((336 * 360) / (256 * 0.03));
		expect(camera?.zoom).toBeLessThanOrEqual(byWidth + 1e-9);
		expect(fitted({ fit: route }, { width: 400, height: 4000 })?.zoom).toBeCloseTo(byWidth, 6);
	});

	test("leaves room for what lies over the map", () => {
		const free = fitted({ fit: route }, size)?.zoom ?? 0;
		const covered = fitted({ fit: route }, size, { bottom: 100 })?.zoom ?? 0;
		expect(covered).toBeLessThan(free);
	});

	test("one place, no place and no size", () => {
		expect(fitted({ fit: route.slice(0, 1) }, size)?.zoom).toBe(17);
		expect(fitted({ fit: [] }, size)).toBeUndefined();
		expect(fitted({ fit: route }, undefined)).toBeUndefined();
		expect(nativeProps.camera({ cameraPosition: { fit: route } })).toBeNull();
		expect(fitted({ zoom: 3 }, undefined)).toEqual({ zoom: 3 });
	});
});

test("on the website a style can be JSON", () => {
	expect(readStyle(DEFAULT_STYLES.dark)).toBe(DEFAULT_STYLES.dark);
	expect(readStyle(' {"version":8,"sources":{},"layers":[]}')).toMatchObject({ version: 8 });
});

describe("a line that grows", () => {
	const at = (step: number) => ({ latitude: 41 + step / 1000, longitude: 2 });
	const steps = (count: number) => Array.from({ length: count }, (_, step) => at(step));
	const line = (coordinates: ReturnType<typeof steps>, color = "#ffcb05") => [
		{ id: "route", coordinates, color },
	];

	test("sends only its new end", () => {
		const send = lineSender();
		const whole = send(line(steps(300)));
		expect(JSON.parse(whole.polylines)[0].coordinates).toHaveLength(300);
		expect(whole.ends).toBe("[[]]");
		// The coordinates are new objects, as an app may make them each time.
		const longer = send(line(steps(302)));
		expect(longer.polylines).toBe(whole.polylines);
		expect(JSON.parse(longer.ends)).toEqual([[at(300), at(301)]]);
		// The end is all that came since, so nothing is missing if the phone skips one.
		expect(JSON.parse(send(line(steps(303))).ends)[0]).toHaveLength(3);
	});

	test("is sent whole when anything else changed", () => {
		const send = lineSender();
		send(line(steps(300)));
		const moved = steps(300);
		moved[150] = at(9);
		for (const lines of [
			line(moved),
			line(steps(299)),
			line(steps(299), "#171b19"),
			line(steps(600)),
			[...line(steps(600)), { id: "other", coordinates: steps(2) }],
			[],
		]) {
			const { polylines, ends } = send(lines);
			expect(JSON.parse(polylines)).toEqual(lines);
			expect(JSON.parse(ends).flat()).toEqual([]);
		}
	});
});
