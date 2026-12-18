import { nativeModule, type PermissionResponse } from "sveltynx/module";
import View from "./native/MapView.svelte";
import type { MapViewComponent, MapView as MapViewInstance } from "./types.js";

export { PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const maps = nativeModule("Maps");

/** A map: Apple's or MapLibre on iOS, Google's or MapLibre on Android, as `sveltynx.config.js` chose. */
export const MapView = View as unknown as MapViewComponent;
/** What `bind:this` gives. */
export type MapView = MapViewInstance;

/** Expo's names for the same map, so code written for `expo-maps` runs unchanged. */
export const AppleMaps = { View: MapView };
export const GoogleMaps = { View: MapView };

/** Whether the app may show where the user is. It needs `maps.userLocation` in sveltynx.config.js. */
export const getPermissionsAsync = (): Promise<PermissionResponse> =>
	maps.callAsync("getPermissions");

export const requestPermissionsAsync = (): Promise<PermissionResponse> =>
	maps.callAsync("requestPermissions");
