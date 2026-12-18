// The examples here are the `+layout.svelte` files the docs show, so they import `./$types` as a
// route would. SvelteKit writes that file for routes only; this one stands in for it.
import type { Snippet } from "svelte";

export type LayoutProps = { children: Snippet };
