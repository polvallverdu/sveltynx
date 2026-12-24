import { redirect } from "@sveltejs/kit";
import { endSession, userIn } from "#lib/server/accounts.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => ({ user: userIn(locals) });

export const actions = {
	signOut({ cookies }) {
		const session = cookies.get("session");
		if (session) endSession(session);
		cookies.delete("session", { path: "/" });
		redirect(303, "/login");
	},
} satisfies Actions;
