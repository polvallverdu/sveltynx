declare module "*.svelte" {
	import type { MapView, MapViewProps } from "@sveltynx/maps";
	import type { Component } from "svelte";

	const component: Component<MapViewProps, MapView>;
	export default component;
}
