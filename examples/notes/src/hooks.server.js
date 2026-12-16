import { redirect } from "@sveltejs/kit";
import { userOf } from "#lib/server/store.js";

/** @type {import("@sveltejs/kit").Handle} */
export function handle({ event, resolve }) {
	event.locals.user = userOf(event.cookies.get("session"));
	const isPublic = event.route.id === null || event.route.id === "/login";
	if (!event.locals.user && !isPublic) redirect(303, "/login");
	return resolve(event);
}
