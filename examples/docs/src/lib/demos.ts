import type { Component } from "svelte";

/**
 * Each file in `src/demos` is an example, written as a `+page.svelte` (or a `+layout.svelte`). The
 * docs show its code. `x-layout` and `x-page` are a layout and the page inside it, shown together.
 */
const files = import.meta.glob<{ default: Component }>("../demos/*.svelte");

const nameOf = (file: string) => file.slice("../demos/".length, -".svelte".length);

export const names = Object.keys(files).map(nameOf).sort();

async function load(name: string): Promise<Component | undefined> {
	const found = files[`../demos/${name}.svelte`];
	return found ? (await found()).default : undefined;
}

export interface Demo {
	/** The example the page is about. The editor's code takes its place. */
	component: Component;
	/** The layout around it, when it is a page of a layout. */
	layout?: Component;
	/** The page inside it, when it is a layout. */
	page?: Component;
}

export async function loadDemo(name: string): Promise<Demo | undefined> {
	const component = await load(name);
	if (!component) return undefined;
	const pair = name.match(/^(.*)-(layout|page)$/);
	if (!pair) return { component };
	const [, prefix, kind] = pair;
	return kind === "layout"
		? { component, page: await load(`${prefix}-page`) }
		: { component, layout: await load(`${prefix}-layout`) };
}
