declare module "*.svelte" {
	import type { WebView, WebViewProps } from "@sveltynx/web-view";
	import type { Component } from "svelte";

	const component: Component<WebViewProps, WebView>;
	export default component;
}
