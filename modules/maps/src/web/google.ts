/// <reference types="google.maps" />
import { clicked, withIds } from "../shared.js";
import type { Coordinates, MapViewProps, SetCameraPositionConfig } from "../types.js";
import { throttle, type WebMap } from "./engine.js";

let loading: Promise<typeof google.maps> | undefined;

/** Google's script, once for the page. The key is the website's, which is public by design. */
function loadGoogle(key: string): Promise<typeof google.maps> {
	loading ??= new Promise((resolve, reject) => {
		const name = `sveltynxMaps${Date.now()}`;
		(window as unknown as Record<string, () => void>)[name] = () => resolve(google.maps);
		const script = document.createElement("script");
		script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&loading=async&callback=${name}`;
		script.async = true;
		script.onerror = () => reject(new Error("Google's Maps JavaScript API did not load"));
		document.head.append(script);
	});
	return loading;
}

const latLng = (point: Coordinates | undefined) => ({
	lat: point?.latitude ?? 0,
	lng: point?.longitude ?? 0,
});

const MAP_TYPES: Record<string, string> = {
	STANDARD: "roadmap",
	NORMAL: "roadmap",
	HYBRID: "hybrid",
	SATELLITE: "satellite",
	IMAGERY: "satellite",
	TERRAIN: "terrain",
};

/** Google's Maps JavaScript API, chosen with `maps.web: "google"`. */
export async function createGoogle(
	container: HTMLElement,
	key: string | undefined,
	first: MapViewProps,
	dark: boolean,
	getProps: () => MapViewProps,
): Promise<WebMap> {
	if (!key) {
		throw new Error(
			'maps.web is "google", which needs maps.googleMapsApiKey.web in sveltynx.config.js or GOOGLE_MAPS_WEB_API_KEY',
		);
	}
	const maps = await loadGoogle(key);
	const map = new maps.Map(container, {
		center: latLng(first.cameraPosition?.coordinates),
		zoom: first.cameraPosition?.zoom ?? 2,
		colorScheme: dark ? "DARK" : "LIGHT",
		...(first.mapOptions?.mapId && { mapId: first.mapOptions.mapId }),
		clickableIcons: first.properties?.selectionEnabled ?? true,
	});
	type Shape = google.maps.Marker | google.maps.Polyline | google.maps.Polygon | google.maps.Circle;
	const drawn = new Map<string, { shape: Shape; json: string }>();
	let lastCamera = JSON.stringify(first.cameraPosition ?? null);
	let traffic: google.maps.TrafficLayer | undefined;

	const moved = throttle(() => {
		const center = map.getCenter();
		const bounds = map.getBounds();
		if (!center || !bounds) return;
		const north = bounds.getNorthEast();
		const south = bounds.getSouthWest();
		getProps().oncameramove?.({
			coordinates: { latitude: center.lat(), longitude: center.lng() },
			zoom: map.getZoom() ?? 0,
			tilt: map.getTilt() ?? 0,
			bearing: map.getHeading() ?? 0,
			latitudeDelta: north.lat() - south.lat(),
			longitudeDelta: north.lng() - south.lng(),
		});
	});
	map.addListener("bounds_changed", () => moved.moving());
	map.addListener("idle", () => moved.stopped());
	maps.event.addListenerOnce(map, "tilesloaded", () => getProps().onmaploaded?.());
	map.addListener("click", (event: google.maps.MapMouseEvent | google.maps.IconMouseEvent) => {
		const at = event.latLng;
		if (!at) return;
		const coordinates = { latitude: at.lat(), longitude: at.lng() };
		if ("placeId" in event && event.placeId) {
			getProps().onpoiclick?.({ name: event.placeId, coordinates });
			return;
		}
		getProps().onmapclick?.({ coordinates });
	});
	map.addListener("contextmenu", (event: google.maps.MapMouseEvent) => {
		if (event.latLng) {
			getProps().onmaplongclick?.({
				coordinates: { latitude: event.latLng.lat(), longitude: event.latLng.lng() },
			});
		}
	});

	function place(key: string, json: string, make: () => Shape, kind: string, id: string) {
		const old = drawn.get(key);
		if (old?.json === json) return;
		old?.shape.setMap(null);
		const shape = make();
		shape.addListener("click", () => clicked(getProps(), { kind, id }));
		drawn.set(key, { shape, json });
	}

	function settle(props: MapViewProps, isDark: boolean) {
		const ui = props.uiSettings ?? {};
		const on = (value: boolean | undefined) => value ?? true;
		map.setOptions({
			colorScheme: isDark ? "DARK" : "LIGHT",
			mapTypeId: MAP_TYPES[props.properties?.mapType ?? "NORMAL"] ?? "roadmap",
			minZoom: props.properties?.minZoomPreference ?? null,
			maxZoom: props.properties?.maxZoomPreference ?? null,
			zoomControl: ui.zoomControlsEnabled ?? true,
			rotateControl: on(ui.compassEnabled),
			scaleControl: ui.scaleBarEnabled ?? false,
			gestureHandling: on(ui.scrollGesturesEnabled) ? "auto" : "none",
			styles: props.properties?.mapStyleOptions
				? (JSON.parse(props.properties.mapStyleOptions.json) as google.maps.MapTypeStyle[])
				: null,
		});
		if ((props.properties?.isTrafficEnabled ?? false) !== Boolean(traffic)) {
			traffic?.setMap(null);
			traffic = props.properties?.isTrafficEnabled ? new maps.TrafficLayer() : undefined;
			traffic?.setMap(map);
		}
		const keep = new Set<string>();
		const markers = [
			...withIds(props.markers, "marker").map((one) => ({ ...one, kind: "marker" })),
			...withIds(props.annotations, "annotation").map((one) => ({ ...one, kind: "annotation" })),
		];
		for (const marker of markers) {
			const key = `${marker.kind}:${marker.id}`;
			keep.add(key);
			place(
				key,
				JSON.stringify(marker),
				() =>
					new maps.Marker({
						map,
						position: latLng(marker.coordinates),
						title: marker.title ?? "",
						draggable: marker.draggable ?? false,
						zIndex: marker.zIndex ?? 0,
						...(marker.icon && { icon: marker.icon }),
					}),
				marker.kind,
				marker.id,
			);
		}
		for (const line of withIds(props.polylines, "polyline")) {
			const key = `polyline:${line.id}`;
			keep.add(key);
			place(
				key,
				JSON.stringify(line),
				() =>
					new maps.Polyline({
						map,
						path: line.coordinates.map(latLng),
						strokeColor: line.color ?? "#1d4ed8",
						strokeWeight: line.width ?? 3,
						geodesic: line.geodesic ?? line.contourStyle === "GEODESIC",
					}),
				"polyline",
				line.id,
			);
		}
		for (const polygon of withIds(props.polygons, "polygon")) {
			const key = `polygon:${polygon.id}`;
			keep.add(key);
			place(
				key,
				JSON.stringify(polygon),
				() =>
					new maps.Polygon({
						map,
						paths: polygon.coordinates.map(latLng),
						fillColor: polygon.color ?? "#1d4ed8",
						fillOpacity: polygon.color ? 1 : 0.3,
						strokeColor: polygon.lineColor ?? "#1d4ed8",
						strokeWeight: polygon.lineWidth ?? 1,
					}),
				"polygon",
				polygon.id,
			);
		}
		for (const circle of withIds(props.circles, "circle")) {
			const key = `circle:${circle.id}`;
			keep.add(key);
			place(
				key,
				JSON.stringify(circle),
				() =>
					new maps.Circle({
						map,
						center: latLng(circle.center),
						radius: circle.radius,
						fillColor: circle.color ?? "#1d4ed8",
						fillOpacity: circle.color ? 1 : 0.3,
						strokeColor: circle.lineColor ?? "#1d4ed8",
						strokeWeight: circle.lineWidth ?? 1,
					}),
				"circle",
				circle.id,
			);
		}
		for (const [key, { shape }] of drawn) {
			if (keep.has(key)) continue;
			shape.setMap(null);
			drawn.delete(key);
		}
		const cameraJson = JSON.stringify(props.cameraPosition ?? null);
		if (cameraJson !== lastCamera) {
			lastCamera = cameraJson;
			if (props.cameraPosition) void setCamera(props.cameraPosition);
		}
	}

	async function setCamera(config: SetCameraPositionConfig): Promise<void> {
		const options: google.maps.CameraOptions = {
			...(config.coordinates && { center: latLng(config.coordinates) }),
			...(config.zoom !== undefined && { zoom: config.zoom }),
			...(config.tilt !== undefined && { tilt: config.tilt }),
			...(config.bearing !== undefined && { heading: config.bearing }),
		};
		if (config.duration && options.center) map.panTo(options.center);
		map.moveCamera(options);
	}

	settle(first, dark);
	return {
		update: settle,
		setCamera,
		selectMarker(id, { zoom, moveCamera = true }) {
			if (id === undefined) return;
			const found = drawn.get(`marker:${id}`) ?? drawn.get(`annotation:${id}`);
			const position =
				found && "getPosition" in found.shape ? found.shape.getPosition() : undefined;
			if (position && moveCamera)
				map.moveCamera({ center: position, ...(zoom !== undefined && { zoom }) });
		},
		destroy() {
			for (const { shape } of drawn.values()) shape.setMap(null);
			drawn.clear();
		},
	};
}
