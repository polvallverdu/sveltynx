import type {
	Annotation,
	CameraPosition,
	Circle,
	ContentPadding,
	Coordinates,
	MapColorScheme,
	MapStyle,
	MapViewProps,
	Marker,
	Polygon,
	Polyline,
} from "./types.js";

/** OpenFreeMap's styles of OpenStreetMap: free, without a key or a limit. */
export const DEFAULT_STYLES = {
	light: "https://tiles.openfreemap.org/styles/liberty",
	dark: "https://tiles.openfreemap.org/styles/dark",
};

/**
 * MapLibre's tiles are 512 points wide and Google's 256, so the same view is one zoom level lower
 * in MapLibre. The API takes Google's, as Expo's does, on every map.
 */
export const MAPLIBRE_ZOOM_OFFSET = 1;

/** Things without an `id` get one from their place, so the phone can tell which one changed. */
export function withIds<Item extends { id?: string }>(
	items: readonly Item[] | undefined,
	kind: string,
): (Item & { id: string })[] {
	return (items ?? []).map((item, index) => ({ ...item, id: item.id ?? `${kind}-${index}` }));
}

export function isDarkScheme(scheme: MapColorScheme | undefined, appIsDark: boolean): boolean {
	if (scheme === "DARK") return true;
	if (scheme === "LIGHT") return false;
	return appIsDark;
}

/** The style for now: the app's own, or OpenFreeMap's. */
export function styleFor(style: MapStyle | undefined, dark: boolean): string {
	if (typeof style === "string") return style;
	return (style ?? DEFAULT_STYLES)[dark ? "dark" : "light"];
}

export interface Size {
	width: number;
	height: number;
}

const MAX_LATITUDE = 85.051129;
/** A single place, or a very short route, is not shown closer than this. */
const MAX_FIT_ZOOM = 17;

/** From 0 at the left and the top of the flat world map to 1 at the right and the bottom. */
function toFlat({ latitude = 0, longitude = 0 }: Coordinates): [x: number, y: number] {
	const angle = (Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude)) * Math.PI) / 180;
	return [
		(longitude + 180) / 360,
		(1 - Math.log(Math.tan(angle) + 1 / Math.cos(angle)) / Math.PI) / 2,
	];
}

/**
 * A camera with `fit` as one with `coordinates` and `zoom`, for a map of this size. Without a size, as
 * the map is not on the page yet, there is none.
 */
export function fitted<Camera extends CameraPosition>(
	camera: Camera | undefined,
	size: Size | undefined,
	content: ContentPadding = {},
): Camera | undefined {
	if (!camera?.fit) return camera;
	const { fit, fitPadding = 32, ...rest } = camera;
	if (!fit.length || !size?.width || !size.height) return undefined;
	const width = size.width - (content.start ?? 0) - (content.end ?? 0) - 2 * fitPadding;
	const height = size.height - (content.top ?? 0) - (content.bottom ?? 0) - 2 * fitPadding;
	let [left, top, right, bottom] = [1, 1, 0, 0];
	for (const point of fit) {
		const [x, y] = toFlat(point);
		left = Math.min(left, x);
		right = Math.max(right, x);
		top = Math.min(top, y);
		bottom = Math.max(bottom, y);
	}
	// The world is 256 points wide at zoom 0, and twice as wide at each level after it.
	const scale = Math.min(
		Math.max(width, 1) / 256 / (right - left),
		Math.max(height, 1) / 256 / (bottom - top),
	);
	const latitude = (Math.atan(Math.sinh(Math.PI * (1 - (top + bottom)))) * 180) / Math.PI;
	return {
		...(rest as unknown as Camera),
		coordinates: { latitude, longitude: ((left + right) / 2) * 360 - 180 },
		zoom: Math.max(0, Math.min(MAX_FIT_ZOOM, Math.log2(scale))),
	};
}

/** Longer ends than this become part of the line that the phone keeps. */
const LONGEST_END = 200;

/**
 * Lines as the phone gets them. A line crosses as text, so one that grows, such as a route while it is
 * walked, sends only its new end each time: `ends` has what comes after `polylines`, for each of them.
 */
export function lineSender(): (lines: readonly Polyline[] | undefined) => {
	polylines: string;
	ends: string;
} {
	let sent: { style: string; coordinates: readonly Coordinates[] }[] = [];
	let text = "[]";
	return (lines) => {
		const next = withIds(lines, "polyline").map(({ coordinates, ...style }) => ({
			style: JSON.stringify(style),
			coordinates,
		}));
		// Two lines may share their coordinates, such as a route and its dark edge.
		const checked = new Map<readonly Coordinates[], readonly Coordinates[]>();
		const continues = (before: readonly Coordinates[], now: readonly Coordinates[]) => {
			if (checked.get(now) === before) return true;
			const more = now.length - before.length;
			if (more < 0 || more > LONGEST_END) return false;
			if (!before.every((one, index) => isSame(one, now[index]))) return false;
			checked.set(now, before);
			return true;
		};
		const isLonger =
			next.length === sent.length &&
			next.every(({ style, coordinates }, index) => {
				const before = sent[index];
				return before?.style === style && continues(before.coordinates, coordinates);
			});
		if (!isLonger) {
			const copies = new Map(next.map(({ coordinates }) => [coordinates, [...coordinates]]));
			sent = next.map((line) => ({ ...line, coordinates: copies.get(line.coordinates) ?? [] }));
			text = JSON.stringify(withIds(lines, "polyline"));
		}
		const ends = next.map(({ coordinates }, index) =>
			coordinates.slice(sent[index]?.coordinates.length),
		);
		return { polylines: text, ends: JSON.stringify(ends) };
	};
}

const isSame = (a: Coordinates, b: Coordinates | undefined) =>
	a === b || (a.latitude === b?.latitude && a.longitude === b?.longitude);

/**
 * What the phone gets: each list in a prop of its own, as JSON, so it changes only what changed. Each
 * is a function that reads only what it needs, so `MapView.svelte` works it out again only when that
 * changed: a marker that moves along a route must not fit the camera to the whole route each time.
 */
export const nativeProps = {
	markers: (props: MapViewProps) =>
		JSON.stringify([
			...withIds(props.markers, "marker").map((marker) => ({ ...marker, kind: "marker" })),
			...withIds(props.annotations, "annotation").map((one) => ({ ...one, kind: "annotation" })),
		]),
	polygons: (props: MapViewProps) => JSON.stringify(withIds(props.polygons, "polygon")),
	circles: (props: MapViewProps) => JSON.stringify(withIds(props.circles, "circle")),
	ui: (props: MapViewProps) => JSON.stringify(props.uiSettings ?? {}),
	properties: (props: MapViewProps) => JSON.stringify(props.properties ?? {}),
	padding: (props: MapViewProps) => JSON.stringify(props.contentPadding ?? {}),
	camera: (props: MapViewProps, size?: Size) => {
		const camera = fitted(props.cameraPosition, size, props.contentPadding);
		return camera ? JSON.stringify(camera) : null;
	},
	userLocation: (props: MapViewProps) =>
		props.userLocation ? JSON.stringify(props.userLocation) : null,
};

/** The events that somebody listens to, with commas, as only those cross. */
export function listenedEvents(props: MapViewProps): string {
	const events: [keyof MapViewProps, string][] = [
		["onmapclick", "mapclick"],
		["onmaplongclick", "maplongclick"],
		["onpoiclick", "poiclick"],
		["oncameramove", "cameramove"],
		["onpolylineclick", "polylineclick"],
		["onpolygonclick", "polygonclick"],
		["oncircleclick", "circleclick"],
	];
	return events
		.filter(([prop]) => props[prop])
		.map(([, event]) => event)
		.join(",");
}

/** Finds what a tap hit by the id the phone sends back. */
export function byId<Item extends { id?: string }>(
	items: readonly Item[] | undefined,
	kind: string,
	id: string,
): Item | undefined {
	return items?.find((item, index) => (item.id ?? `${kind}-${index}`) === id);
}

/** Calls the handler of what was tapped with the page's own object, as Expo does. */
export function clicked(props: MapViewProps, detail: { kind: string; id: string }): void {
	switch (detail.kind) {
		case "marker": {
			const marker = byId<Marker>(props.markers, "marker", detail.id);
			if (marker) props.onmarkerclick?.(marker);
			return;
		}
		case "annotation": {
			const annotation = byId<Annotation>(props.annotations, "annotation", detail.id);
			if (annotation) props.onannotationclick?.(annotation);
			return;
		}
		case "polyline": {
			const line = byId<Polyline>(props.polylines, "polyline", detail.id);
			if (line) props.onpolylineclick?.(line);
			return;
		}
		case "polygon": {
			const polygon = byId<Polygon>(props.polygons, "polygon", detail.id);
			if (polygon) props.onpolygonclick?.(polygon);
			return;
		}
		case "circle": {
			const circle = byId<Circle>(props.circles, "circle", detail.id);
			if (circle) props.oncircleclick?.(circle);
		}
	}
}

const EARTH_RADIUS = 6_371_008.8;

/** A circle on the earth as a ring of points, for maps that only draw polygons. */
export function circleRing(center: Coordinates, radius: number, steps = 64): [number, number][] {
	const latitude = ((center.latitude ?? 0) * Math.PI) / 180;
	const longitude = ((center.longitude ?? 0) * Math.PI) / 180;
	const angle = radius / EARTH_RADIUS;
	const ring: [number, number][] = [];
	for (let step = 0; step <= steps; step++) {
		const bearing = (2 * Math.PI * step) / steps;
		const lat = Math.asin(
			Math.sin(latitude) * Math.cos(angle) +
				Math.cos(latitude) * Math.sin(angle) * Math.cos(bearing),
		);
		const lng =
			longitude +
			Math.atan2(
				Math.sin(bearing) * Math.sin(angle) * Math.cos(latitude),
				Math.cos(angle) - Math.sin(latitude) * Math.sin(lat),
			);
		ring.push([(lng * 180) / Math.PI, (lat * 180) / Math.PI]);
	}
	return ring;
}

/** `[longitude, latitude]`, as GeoJSON has them. */
export const lngLat = (point: Coordinates | undefined): [number, number] => [
	point?.longitude ?? 0,
	point?.latitude ?? 0,
];

/** A changed `cameraPosition` moves the map; the same one again does not. */
export const sameCamera = (a: CameraPosition | undefined, b: CameraPosition | undefined) =>
	JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
