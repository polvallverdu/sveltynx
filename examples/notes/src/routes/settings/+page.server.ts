import { redirect } from "@sveltejs/kit";
import { userIn } from "#lib/server/session.ts";
import { addSamples, signOut } from "#lib/server/store.ts";
import type { Actions } from "./$types";

export const actions = {
	signOut({ cookies }) {
		const session = cookies.get("session");
		if (session) signOut(session);
		cookies.delete("session", { path: "/" });
		redirect(303, "/login");
	},
	samples({ locals }) {
		addSamples(userIn(locals), 1000);
		return { added: 1000 };
	},
} satisfies Actions;
