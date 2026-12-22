import type { Component } from "svelte";

export type { PermissionResponse } from "sveltynx/module";

export interface Coordinates {
	latitude?: number;
	longitude?: number;
}

/** Zoom levels are Google's on every map: 0 shows the whole world, 20 a house. */
export interface CameraPosition {
	coordinates?: Coordinates;
	zoom?: number;
	/** Shows all of these, such as a route, in place of `coordinates` and `zoom`. */
	fit?: readonly Coordinates[];
	/** How many points stay free around `fit`, inside the map's `contentPadding`. 32 without it. */
	fitPadding?: number;
}

export interface SetCameraPositionConfig extends CameraPosition {
	/** Degrees from straight down. */
	tilt?: number;
	/** Degrees from north, clockwise. */
	bearing?: number;
	/** Milliseconds. Without it the map jumps. */
	duration?: number;
}

export interface CameraMoveEvent {
	coordinates: Coordinates;
	zoom: number;
	tilt: number;
	bearing: number;
	/** The height of what shows, in degrees of latitude. */
	latitudeDelta: number;
	/** The width of what shows, in degrees of longitude. */
	longitudeDelta: number;
}

/** Where on the icon its coordinates are, from 0 to 1. */
export interface Anchor {
	x: number;
	y: number;
}

export interface Marker {
	id?: string;
	coordinates?: Coordinates;
	title?: string;
	/** Google: the line under the title in the bubble. */
	snippet?: string;
	tintColor?: string;
	/** A picture instead of the pin: an address of the web, a file or an asset. */
	icon?: string;
	anchor?: Anchor;
	/** iOS, Apple Maps: an SF Symbol in the pin. */
	systemImage?: string;
	/** iOS, Apple Maps: up to 3 letters in the pin. */
	monogram?: string;
	zIndex?: number;
	/** Google: the user can drag it. */
	draggable?: boolean;
	/** Google: its bubble shows without a tap. */
	showCallout?: boolean;
}

/** Apple's `annotations` are markers with text of their own. */
export interface Annotation extends Marker {
	backgroundColor?: string;
	text?: string;
	textColor?: string;
}

export interface Polyline {
	id?: string;
	coordinates: Coordinates[];
	color?: string;
	/** In points. */
	width?: number;
	/** Follows the earth's curve. */
	geodesic?: boolean;
	contourStyle?: "STRAIGHT" | "GEODESIC";
}

export interface Polygon {
	id?: string;
	coordinates: Coordinates[];
	color?: string;
	lineColor?: string;
	lineWidth?: number;
}

export interface Circle {
	id?: string;
	center: Coordinates;
	/** In meters. */
	radius: number;
	color?: string;
	lineColor?: string;
	lineWidth?: number;
}

export interface MapUISettings {
	compassEnabled?: boolean;
	myLocationButtonEnabled?: boolean;
	scaleBarEnabled?: boolean;
	rotationGesturesEnabled?: boolean;
	scrollGesturesEnabled?: boolean;
	tiltGesturesEnabled?: boolean;
	zoomGesturesEnabled?: boolean;
	/** Google, Android: the + and - buttons. */
	zoomControlsEnabled?: boolean;
	/** Google, Android. */
	mapToolbarEnabled?: boolean;
	/** Google: the floors of a building. */
	indoorLevelPickerEnabled?: boolean;
	/** Apple: the button that tilts the map. */
	togglePitchEnabled?: boolean;
}

export const MapType = {
	STANDARD: "STANDARD",
	NORMAL: "NORMAL",
	HYBRID: "HYBRID",
	SATELLITE: "SATELLITE",
	IMAGERY: "IMAGERY",
	TERRAIN: "TERRAIN",
} as const;
export type MapType = (typeof MapType)[keyof typeof MapType];

export interface MapProperties {
	/** Shows the user's dot. The app needs `maps.userLocation` and the permission. */
	isMyLocationEnabled?: boolean;
	isTrafficEnabled?: boolean;
	isBuildingEnabled?: boolean;
	isIndoorEnabled?: boolean;
	/** Google and Apple only. MapLibre's look is its style. */
	mapType?: MapType;
	minZoomPreference?: number;
	maxZoomPreference?: number;
	/** Taps on the map's own places are reported. */
	selectionEnabled?: boolean;
	/** Google: a style of its own, as JSON. */
	mapStyleOptions?: { json: string };
}

export const MapColorScheme = {
	AUTOMATIC: "AUTOMATIC",
	FOLLOW_SYSTEM: "FOLLOW_SYSTEM",
	LIGHT: "LIGHT",
	DARK: "DARK",
} as const;
export type MapColorScheme = (typeof MapColorScheme)[keyof typeof MapColorScheme];

/** A MapLibre style: its address, or the style itself as JSON. */
export type MapStyle = string | { light: string; dark: string };

export interface ContentPadding {
	top?: number;
	bottom?: number;
	start?: number;
	end?: number;
}

export interface MapViewProps {
	class?: string;
	style?: string;
	/** Where it starts. A new value moves it there. */
	cameraPosition?: CameraPosition;
	markers?: Marker[];
	annotations?: Annotation[];
	polylines?: Polyline[];
	polygons?: Polygon[];
	circles?: Circle[];
	uiSettings?: MapUISettings;
	properties?: MapProperties;
	/** Follows the app unless it says `LIGHT` or `DARK`. */
	colorScheme?: MapColorScheme;
	/** MapLibre only. Default: OpenFreeMap's `liberty`, and `dark` in dark mode. */
	mapStyle?: MapStyle;
	/** Google: the id of a map of the Cloud Console, with its style. */
	mapOptions?: { mapId?: string };
	contentPadding?: ContentPadding;
	/** Google: where the user is, and whether the camera follows. */
	userLocation?: { coordinates: Coordinates; followUserLocation: boolean };
	onmaploaded?(): void;
	onmapclick?(event: { coordinates: Coordinates }): void;
	onmaplongclick?(event: { coordinates: Coordinates }): void;
	/** A place of the map's own, with `properties.selectionEnabled`. */
	onpoiclick?(event: { name: string; coordinates: Coordinates }): void;
	onmarkerclick?(marker: Marker): void;
	onannotationclick?(annotation: Annotation): void;
	onpolylineclick?(polyline: Polyline): void;
	onpolygonclick?(polygon: Polygon): void;
	oncircleclick?(circle: Circle): void;
	/** At most 10 times a second while it moves, and once when it stops. */
	oncameramove?(event: CameraMoveEvent): void;
}

/** What `bind:this` gives. */
export interface MapView {
	setCameraPosition(config?: SetCameraPositionConfig): Promise<void>;
	/** Shows the marker's bubble, and moves the camera to it unless `moveCamera` is false. */
	selectMarker(id?: string, options?: { zoom?: number; moveCamera?: boolean }): Promise<void>;
	selectAnnotation(id?: string, options?: { zoom?: number; moveCamera?: boolean }): Promise<void>;
}

export type MapViewComponent = Component<MapViewProps, MapView>;

/** The map each platform draws with, chosen in `sveltynx.config.js`. */
export type MapProvider = "apple" | "google" | "maplibre";
