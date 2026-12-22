import { error } from "@sveltejs/kit";
import { getHike, HIKES } from "#lib/db.ts";
import { browser } from "$app/env";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, depends }) => {
	depends(HIKES);
	const hike = await getHike(params.id);
	// The server cannot know a hike that is only in this browser, so the browser looks again.
	if (!hike && browser) error(404, "This hike is not in your journal");
	return { hike };
};
