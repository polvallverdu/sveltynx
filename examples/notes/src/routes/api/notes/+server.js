import { json } from "@sveltejs/kit";
import { listNotes } from "#lib/server/store.js";

export const GET = ({ locals, url }) =>
	json(
		listNotes(locals.user, {
			query: url.searchParams.get("q") ?? "",
			after: Number(url.searchParams.get("after")) || 0,
		}),
	);
