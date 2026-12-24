export { getDrawer } from "../drawer.js";

// A browser has no platform controls and no glass of Android, so it draws the same whatever this says.
export const controls = { native: true, style: "native", background: undefined, accent: undefined };
export { default as Button } from "../drawn/Button.svelte";
export { default as Checkbox } from "../drawn/Checkbox.svelte";
export { default as Header } from "../drawn/Header.svelte";
export { default as Progress } from "../drawn/Progress.svelte";
export { default as Segments } from "../drawn/Segments.svelte";
export { default as Select } from "../drawn/Select.svelte";
export { default as Spinner } from "../drawn/Spinner.svelte";
export { default as Switch } from "../drawn/Switch.svelte";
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
export { default as Tabs } from "./Tabs.svelte";
export { default as Text } from "./Text.svelte";
export { default as View } from "./View.svelte";
