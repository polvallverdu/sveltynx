import { describe, expect, test } from "bun:test";
import {
	circleRing,
	clicked,
	DEFAULT_STYLES,
	isDarkScheme,
	listenedEvents,
	nativeProps,
	sameCamera,
	styleFor,
	withIds,
} from "../src/shared.ts";
import type { Marker, Polygon } from "../src/types.ts";

describe("lists", () => {
	test("things without an id get one from their place", () => {
		expect(withIds([{ id: "a" }, {}], "marker").map((item) => item.id)).toEqual(["a", "marker-1"]);
		expect(withIds(undefined, "marker")).toEqual([]);
	});

	test("markers and annotations go together, each with its kind", () => {
		const props = nativeProps({
			markers: [{ coordinates: { latitude: 1, longitude: 2 } }],
			annotations: [{ id: "x", coordinates: { latitude: 3, longitude: 4 } }],
		});
		const markers = JSON.parse(props.markers);
		expect(markers.map((one: { kind: string; id: string }) => `${one.kind}:${one.id}`)).toEqual([
			"marker:marker-0",
			"annotation:x",
		]);
		expect(props.camera).toBeNull();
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
