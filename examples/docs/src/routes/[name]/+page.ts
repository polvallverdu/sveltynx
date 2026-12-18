import { error } from "@sveltejs/kit";
import { loadDemo, names } from "#lib/demos.ts";
import type { EntryGenerator, PageLoad } from "./$types";

export const entries: EntryGenerator = () => names.map((name) => ({ name }));

export const load: PageLoad = async ({ params }) => {
	const demo = await loadDemo(params.name);
	if (!demo) error(404, `There is no example "${params.name}"`);
	return { demo, name: params.name };
};
