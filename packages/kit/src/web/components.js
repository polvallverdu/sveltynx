export { getDrawer } from "../drawer.js";

// A browser has no platform controls.
export const controls = { native: false, available: false };

export { default as BackHandler } from "./BackHandler.svelte";
export { default as DrawerHost } from "./DrawerHost.svelte";
export { default as Icon } from "./Icon.svelte";
export { default as List } from "./List.svelte";
export { default as TabHost } from "./TabHost.svelte";
