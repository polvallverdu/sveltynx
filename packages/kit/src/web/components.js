export { getDrawer } from "../drawer.js";

// A browser has no platform controls, so the components draw themselves whatever this says.
export const controls = { native: true };

export { default as BackHandler } from "./BackHandler.svelte";
export { default as Blur } from "./Blur.svelte";
export { default as DrawerHost } from "./DrawerHost.svelte";
export { default as Icon } from "./Icon.svelte";
export { default as Image } from "./Image.svelte";
export { default as List } from "./List.svelte";
export { default as ScrollView } from "./ScrollView.svelte";
export { default as Shape } from "./Shape.svelte";
export { default as Slider } from "./Slider.svelte";
export { default as TabHost } from "./TabHost.svelte";
export { default as Text } from "./Text.svelte";
export { default as View } from "./View.svelte";
