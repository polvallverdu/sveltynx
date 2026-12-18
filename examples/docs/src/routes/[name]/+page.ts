import { error } from "@sveltejs/kit";
import { loadDemo, names } from "#lib/demos";
import type { EntryGenerator, PageLoad } from "./$types";

export const entries: EntryGenerator = () => names.map((name) => ({ name }));

export const load: PageLoad = async ({ params }) => {
	const component = await loadDemo(params.name);
	if (!component) error(404, `There is no example "${params.name}"`);
	return { component, name: params.name };
};
