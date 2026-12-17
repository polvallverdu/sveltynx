declare module "*.svelte" {
	import type { CameraViewProps } from "@sveltynx/camera";
	import type { Component } from "svelte";

	const component: Component<CameraViewProps>;
	export default component;
}
