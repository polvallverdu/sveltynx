declare module "*.svelte" {
	import type { Component } from "svelte";

	const component: Component<Record<string, unknown>, object, string>;
	export default component;
}
