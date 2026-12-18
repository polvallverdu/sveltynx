import { type PermissionResponse, PermissionStatus } from "sveltynx/module";
import type { MapViewComponent, MapView as MapViewInstance } from "./types.js";
import View from "./web/MapView.svelte";

export { PermissionStatus } from "sveltynx/module";
export * from "./types.js";

/** A map: MapLibre GL JS, or Google's when `maps.web` in sveltynx.config.js says `"google"`. */
export const MapView = View as unknown as MapViewComponent;
/** What `bind:this` gives. */
export type MapView = MapViewInstance;

export const AppleMaps = { View: MapView };
export const GoogleMaps = { View: MapView };

const response = (status: PermissionStatus): PermissionResponse => ({
	status,
	granted: status === PermissionStatus.GRANTED,
	canAskAgain: status !== PermissionStatus.DENIED,
	expires: "never",
});

export async function getPermissionsAsync(): Promise<PermissionResponse> {
	const permissions = typeof navigator === "undefined" ? undefined : navigator.permissions;
	const state = (await permissions?.query({ name: "geolocation" }))?.state;
	if (state === "granted" || state === "denied") return response(state);
	return response(PermissionStatus.UNDETERMINED);
}

/** A browser asks when a page first wants the position, so this asks for it once. */
export async function requestPermissionsAsync(): Promise<PermissionResponse> {
	const known = await getPermissionsAsync();
	if (known.status !== PermissionStatus.UNDETERMINED) return known;
	await new Promise<void>((resolve) =>
		navigator.geolocation.getCurrentPosition(
			() => resolve(),
			() => resolve(),
		),
	);
	return getPermissionsAsync();
}
