declare module "*.svelte" {
	import type { VideoViewProps } from "@sveltynx/video";
	import type { Component } from "svelte";

	const component: Component<VideoViewProps>;
	export default component;
}
