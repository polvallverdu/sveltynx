declare module "*.svelte" {
	import type { VideoViewMethods, VideoViewProps } from "@sveltynx/video";
	import type { Component } from "svelte";

	const component: Component<VideoViewProps, VideoViewMethods>;
	export default component;
}
