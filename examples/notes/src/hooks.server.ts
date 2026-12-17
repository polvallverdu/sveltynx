import { redirect } from "@sveltejs/kit";
import type { Handle } from "@sveltejs/kit/hooks";
import { userOf } from "#lib/server/store.ts";

export const handle: Handle = ({ event, resolve }) => {
	event.locals.user = userOf(event.cookies.get("session"));
	const isPublic =
		event.route.id === null || event.route.id === "/login" || event.route.id === "/components";
	if (!event.locals.user && !isPublic) redirect(303, "/login");
	return resolve(event);
};
