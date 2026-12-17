export { getDrawer } from "../drawer.js";

// A browser has no platform controls, so the components draw themselves whatever this says.
export const controls = { native: true };

export { default as BackHandler } from "./BackHandler.svelte";
export { default as Blur } from "./Blur.svelte";
export { default as DrawerHost } from "./DrawerHost.svelte";
export { default as Icon } from "./Icon.svelte";
export { default as List } from "./List.svelte";
export { default as Slider } from "./Slider.svelte";
export { default as TabHost } from "./TabHost.svelte";
