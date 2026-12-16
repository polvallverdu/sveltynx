import { json } from "@sveltejs/kit";
import { userIn } from "#lib/server/session.ts";
import { listNotes } from "#lib/server/store.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ locals, url }) =>
	json(
		listNotes(userIn(locals), {
			query: url.searchParams.get("q") ?? "",
			after: Number(url.searchParams.get("after")) || 0,
		}),
	);
