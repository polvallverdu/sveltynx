import type { Handle } from "@sveltejs/kit/hooks";
import { userOf } from "#lib/server/accounts.ts";

export const handle: Handle = ({ event, resolve }) => {
	event.locals.user = userOf(event.cookies.get("session"));
	return resolve(event);
};
