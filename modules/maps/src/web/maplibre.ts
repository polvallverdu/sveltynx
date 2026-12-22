import type {
	GeoJSONSource,
	Map as LibreMap,
	Marker as LibreMarker,
	LngLatLike,
	MapMouseEvent,
	StyleSpecification,
} from "maplibre-gl";
import { circleRing, clicked, lngLat, MAPLIBRE_ZOOM_OFFSET, styleFor, withIds } from "../shared.js";
import type { MapViewProps, Marker } from "../types.js";
import { throttle, type WebMap } from "./engine.js";

const LINES = "sveltynx-lines";
const SHAPES = "sveltynx-shapes";

/** A style is an address or JSON. MapLibre here takes a text only as an address. */
export const readStyle = (style: string): string | StyleSpecification =>
	style.trimStart().startsWith("{") ? JSON.parse(style) : style;

/** MapLibre GL JS, loaded with the first map. */
export async function createMapLibre(
	container: HTMLElement,
	first: MapViewProps,
	dark: boolean,
	getProps: () => MapViewProps,
): Promise<WebMap> {
	const [maplibre, worker] = await Promise.all([
		import("maplibre-gl"),
		// MapLibre finds its worker next to itself, which a bundle does not keep. Vite gives its address.
		import("maplibre-gl/dist/maplibre-gl-worker.mjs?url"),
		import("maplibre-gl/dist/maplibre-gl.css"),
	]);
	if (maplibre.getWorkerUrl() !== worker.default) maplibre.setWorkerUrl(worker.default);
	const camera = first.cameraPosition;
	let style = styleFor(first.mapStyle, dark);
	const map: LibreMap = new maplibre.Map({
		container,
		style: readStyle(style),
		center: lngLat(camera?.coordinates),
		zoom: Math.max(0, (camera?.zoom ?? 1) - MAPLIBRE_ZOOM_OFFSET),
		attributionControl: { compact: true },
	});
	const markers = new Map<string, { marker: LibreMarker; json: string }>();
	// Not `isStyleLoaded()`, which is false again while tiles load.
	let isStyled = false;
	let folding: ReturnType<typeof setTimeout> | undefined;
	let lastCamera = JSON.stringify(camera ?? null);
	let props = first;

	const moved = throttle(() => {
		const center = map.getCenter();
		const bounds = map.getBounds();
		getProps().oncameramove?.({
			coordinates: { latitude: center.lat, longitude: center.lng },
			zoom: map.getZoom() + MAPLIBRE_ZOOM_OFFSET,
			tilt: map.getPitch(),
			bearing: map.getBearing(),
			latitudeDelta: bounds.getNorth() - bounds.getSouth(),
			longitudeDelta: bounds.getEast() - bounds.getWest(),
		});
	});
	map.on("move", () => moved.moving());
	map.on("moveend", () => moved.stopped());
	map.on("load", () => {
		getProps().onmaploaded?.();
		// Whose map it is stays open until somebody moves the map, which not every map allows.
		// OpenStreetMap lets it fold into its button after five seconds.
		folding = setTimeout(() => {
			const about = container.querySelector(".maplibregl-ctrl-attrib");
			about?.removeAttribute("open");
			about?.classList.remove("maplibregl-compact-show");
		}, 5000);
	});

	const coordinatesOf = (event: MapMouseEvent) => ({
		latitude: event.lngLat.lat,
		longitude: event.lngLat.lng,
	});
	map.on("click", (event) => {
		const layers = [`${LINES}-line`, `${SHAPES}-fill`].filter((id) => map.getLayer(id));
		const hit = layers.length ? map.queryRenderedFeatures(event.point, { layers })[0] : undefined;
		if (hit) {
			clicked(getProps(), { kind: String(hit.properties.kind), id: String(hit.properties.id) });
		} else {
			getProps().onmapclick?.({ coordinates: coordinatesOf(event) });
		}
	});
	map.on("contextmenu", (event) =>
		getProps().onmaplongclick?.({ coordinates: coordinatesOf(event) }),
	);

	/** Lines and shapes are GeoJSON with their colors in it, drawn by four layers. */
	function draw() {
		if (!isStyled) return;
		const lines = withIds(props.polylines, "polyline").map((line) => ({
			type: "Feature" as const,
			properties: {
				kind: "polyline",
				id: line.id,
				color: line.color ?? "#1d4ed8",
				width: line.width ?? 3,
			},
			geometry: { type: "LineString" as const, coordinates: line.coordinates.map(lngLat) },
		}));
		const shapes = [
			...withIds(props.polygons, "polygon").map((polygon) => ({
				...polygon,
				kind: "polygon",
				ring: polygon.coordinates.map(lngLat),
			})),
			...withIds(props.circles, "circle").map((circle) => ({
				...circle,
				kind: "circle",
				ring: circleRing(circle.center, circle.radius),
			})),
		].map((shape) => ({
			type: "Feature" as const,
			properties: {
				kind: shape.kind,
				id: shape.id,
				color: shape.color ?? "rgba(29, 78, 216, 0.3)",
				lineColor: shape.lineColor ?? "#1d4ed8",
				lineWidth: shape.lineWidth ?? 1,
			},
			geometry: {
				type: "Polygon" as const,
				coordinates: [[...shape.ring, shape.ring[0] ?? [0, 0]]],
			},
		}));
		const put = (id: string, features: unknown[]) => {
			const data = { type: "FeatureCollection", features } as Parameters<
				GeoJSONSource["setData"]
			>[0];
			const source = map.getSource(id) as GeoJSONSource | undefined;
			if (source) source.setData(data);
			else map.addSource(id, { type: "geojson", data });
		};
		put(SHAPES, shapes);
		put(LINES, lines);
		if (!map.getLayer(`${SHAPES}-fill`)) {
			map.addLayer({
				id: `${SHAPES}-fill`,
				type: "fill",
				source: SHAPES,
				paint: { "fill-color": ["get", "color"] },
			});
			map.addLayer({
				id: `${SHAPES}-line`,
				type: "line",
				source: SHAPES,
				paint: { "line-color": ["get", "lineColor"], "line-width": ["get", "lineWidth"] },
			});
			map.addLayer({
				id: `${LINES}-line`,
				type: "line",
				source: LINES,
				layout: { "line-cap": "round", "line-join": "round" },
				paint: { "line-color": ["get", "color"], "line-width": ["get", "width"] },
			});
		}
	}
	map.on("style.load", () => {
		isStyled = true;
		draw();
	});

	/** Markers are elements of the page here, and each keeps its own until it changes. */
	function placeMarkers() {
		const wanted = [
			...withIds(props.markers, "marker").map((marker) => ({ ...marker, kind: "marker" })),
			...withIds(props.annotations, "annotation").map((one) => ({ ...one, kind: "annotation" })),
		];
		const keep = new Set<string>();
		for (const item of wanted) {
			const key = `${item.kind}:${item.id}`;
			keep.add(key);
			const json = JSON.stringify(item);
			const old = markers.get(key);
			if (old?.json === json) continue;
			old?.marker.remove();
			const options: ConstructorParameters<typeof maplibre.Marker>[0] = {
				color: item.tintColor ?? "#ef4444",
				draggable: item.draggable ?? false,
			};
			if (item.icon) {
				const image = document.createElement("img");
				image.src = item.icon;
				image.style.cssText = "width:32px;height:32px;object-fit:contain;cursor:pointer";
				options.element = image;
				options.anchor = "center";
			}
			const marker = new maplibre.Marker(options).setLngLat(lngLat(item.coordinates) as LngLatLike);
			if (item.title || item.snippet) {
				const popup = new maplibre.Popup({ offset: 25, closeButton: false });
				const text = document.createElement("div");
				text.style.color = "#111";
				text.textContent = [item.title, item.snippet].filter(Boolean).join("\n");
				popup.setDOMContent(text);
				marker.setPopup(popup);
			}
			marker.getElement().addEventListener("click", (event: MouseEvent) => {
				event.stopPropagation();
				clicked(getProps(), { kind: item.kind, id: item.id });
			});
			marker.addTo(map);
			if ((item as Marker).showCallout) marker.togglePopup();
			markers.set(key, { marker, json });
		}
		for (const [key, { marker }] of markers) {
			if (keep.has(key)) continue;
			marker.remove();
			markers.delete(key);
		}
	}

	let navigation: InstanceType<typeof maplibre.NavigationControl> | undefined;
	let scale: InstanceType<typeof maplibre.ScaleControl> | undefined;
	let locate: InstanceType<typeof maplibre.GeolocateControl> | undefined;

	function settle(next: MapViewProps, isDark: boolean) {
		props = next;
		const wanted = styleFor(next.mapStyle, isDark);
		if (wanted !== style) {
			style = wanted;
			// Without `diff`, as that takes the lines and shapes away and does not say so.
			isStyled = false;
			map.setStyle(readStyle(wanted), { diff: false });
		}
		const ui = next.uiSettings ?? {};
		const on = (value: boolean | undefined) => value ?? true;
		for (const [handler, enabled] of [
			[map.dragPan, on(ui.scrollGesturesEnabled)],
			[map.scrollZoom, on(ui.zoomGesturesEnabled)],
			[map.doubleClickZoom, on(ui.zoomGesturesEnabled)],
			[map.touchZoomRotate, on(ui.zoomGesturesEnabled)],
			[map.dragRotate, on(ui.rotationGesturesEnabled)],
			[map.touchPitch, on(ui.tiltGesturesEnabled)],
		] as const) {
			if (enabled) handler.enable();
			else handler.disable();
		}
		const wantsCompass = on(ui.compassEnabled);
		if (wantsCompass !== Boolean(navigation)) {
			if (navigation) map.removeControl(navigation);
			navigation = wantsCompass ? new maplibre.NavigationControl({ showZoom: false }) : undefined;
			if (navigation) map.addControl(navigation);
		}
		const wantsScale = ui.scaleBarEnabled ?? false;
		if (wantsScale !== Boolean(scale)) {
			if (scale) map.removeControl(scale);
			scale = wantsScale ? new maplibre.ScaleControl() : undefined;
			if (scale) map.addControl(scale);
		}
		const wantsLocation = next.properties?.isMyLocationEnabled ?? false;
		if (wantsLocation !== Boolean(locate)) {
			if (locate) map.removeControl(locate);
			locate = wantsLocation
				? new maplibre.GeolocateControl({ trackUserLocation: true, showUserLocation: true })
				: undefined;
			if (locate) map.addControl(locate);
		}
		const { minZoomPreference, maxZoomPreference } = next.properties ?? {};
		map.setMinZoom(
			minZoomPreference === undefined ? null : minZoomPreference - MAPLIBRE_ZOOM_OFFSET,
		);
		map.setMaxZoom(
			maxZoomPreference === undefined ? null : maxZoomPreference - MAPLIBRE_ZOOM_OFFSET,
		);
		const padding = next.contentPadding ?? {};
		map.setPadding({
			top: padding.top ?? 0,
			bottom: padding.bottom ?? 0,
			left: padding.start ?? 0,
			right: padding.end ?? 0,
		});
		const cameraJson = JSON.stringify(next.cameraPosition ?? null);
		if (cameraJson !== lastCamera) {
			lastCamera = cameraJson;
			if (next.cameraPosition) void setCamera(next.cameraPosition);
		}
		placeMarkers();
		draw();
	}

	function setCamera(config: {
		coordinates?: { latitude?: number; longitude?: number };
		zoom?: number;
		tilt?: number;
		bearing?: number;
		duration?: number;
	}): Promise<void> {
		const options = {
			...(config.coordinates && { center: lngLat(config.coordinates) as LngLatLike }),
			...(config.zoom !== undefined && { zoom: config.zoom - MAPLIBRE_ZOOM_OFFSET }),
			...(config.tilt !== undefined && { pitch: config.tilt }),
			...(config.bearing !== undefined && { bearing: config.bearing }),
		};
		if (!config.duration) {
			map.jumpTo(options);
			return Promise.resolve();
		}
		return new Promise((resolve) => {
			map.once("moveend", () => resolve());
			map.easeTo({ ...options, duration: config.duration });
		});
	}

	settle(first, dark);
	return {
		update: settle,
		setCamera,
		selectMarker(id, { zoom, moveCamera = true }) {
			for (const { marker } of markers.values())
				if (marker.getPopup()?.isOpen()) marker.togglePopup();
			if (id === undefined) return;
			const found = markers.get(`marker:${id}`) ?? markers.get(`annotation:${id}`);
			if (!found) return;
			if (found.marker.getPopup()) found.marker.togglePopup();
			if (moveCamera) {
				const at = found.marker.getLngLat();
				void setCamera({
					coordinates: { latitude: at.lat, longitude: at.lng },
					zoom,
					duration: 300,
				});
			}
		},
		destroy() {
			clearTimeout(folding);
			map.remove();
		},
	};
}
