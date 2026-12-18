import type { Component } from "svelte";

/** Each file in `src/demos` is an example, written as a `+page.svelte`. The docs show its code. */
const files = import.meta.glob<{ default: Component }>("../demos/*.svelte");

const nameOf = (file: string) => file.slice("../demos/".length, -".svelte".length);

export const names = Object.keys(files).map(nameOf).sort();

export async function loadDemo(name: string): Promise<Component | undefined> {
	const load = files[`../demos/${name}.svelte`];
	return load ? (await load()).default : undefined;
}
