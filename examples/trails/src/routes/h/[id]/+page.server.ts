import { error } from "@sveltejs/kit";
import { getPublished } from "#lib/server/store.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const hike = await getPublished(params.id);
	if (!hike) error(404, "This hike is not here. Maybe its owner took it down.");
	return { hike, address: url.origin + url.pathname };
};
