import { error } from "@sveltejs/kit";
import { rows } from "#lib/server/rows.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ params }) => {
	const row = rows.find(({ id }) => id === params.id);
	if (!row) error(404, "There is no such row");
	return { row };
};
