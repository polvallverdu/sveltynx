declare module "*.svelte" {
	import type { CameraView, CameraViewProps } from "@sveltynx/camera";
	import type { Component } from "svelte";

	const component: Component<CameraViewProps, CameraView>;
	export default component;
}
