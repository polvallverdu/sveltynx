declare module "*.svelte" {
	import type { Component } from "svelte";

	const component: Component<Record<string, unknown>>;
	export default component;
}

/** SvelteKit's `runtime/form-utils.js`, which the build finds. It has no types of its own to import. */
declare module "#kit/form-utils" {
	export function convert_formdata(id: string, data: unknown): Record<string, unknown>;
	export function serialize_binary_form(data: unknown, meta: object): { blob: unknown };
}

/** SvelteKit's `exports/internal/shared.js`, which the build finds too. */
declare module "#kit/internal" {}
