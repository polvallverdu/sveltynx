import { getHike, listHikes } from "#lib/db.ts";
import type { PageLoad } from "./$types";

/** The map opens where you walked last, until a hike starts. */
export const load: PageLoad = async () => {
	const [last] = await listHikes();
	const hike = last && (await getHike(last.id));
	return { lastStart: hike?.points[0] };
};
