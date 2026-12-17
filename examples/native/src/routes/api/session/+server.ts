import { json } from "@sveltejs/kit";
import { endSession, userOf } from "#lib/server/session.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ cookies }) => json(userOf(cookies));

export const DELETE: RequestHandler = ({ cookies }) => {
	endSession(cookies);
	return json(null);
};
