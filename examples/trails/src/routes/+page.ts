import { HIKES, listHikes } from "#lib/db.ts";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ depends }) => {
	depends(HIKES);
	return { hikes: await listHikes() };
};
