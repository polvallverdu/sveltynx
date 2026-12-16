import { redirect } from "@sveltejs/kit";

/** Who is signed in. Anyone else goes to the login. */
export function userIn(locals: App.Locals) {
	if (!locals.user) redirect(303, "/login");
	return locals.user;
}
