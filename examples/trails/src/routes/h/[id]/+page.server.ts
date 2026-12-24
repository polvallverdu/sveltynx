import { error } from "@sveltejs/kit";
import { getPublished } from "#lib/server/store.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ params, url }) => {
	const found = await getPublished(params.id);
	if (!found)
		error(
			404,
			"This hike is not here. Pages go after 30 days, or when their owner takes them down.",
		);
	return { ...found, address: url.origin + url.pathname };
};
