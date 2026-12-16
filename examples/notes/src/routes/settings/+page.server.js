import { redirect } from "@sveltejs/kit";
import { addSamples, signOut } from "#lib/server/store.js";

export const actions = {
	signOut({ cookies }) {
		signOut(cookies.get("session"));
		cookies.delete("session", { path: "/" });
		redirect(303, "/login");
	},
	samples({ locals }) {
		addSamples(locals.user, 1000);
		return { added: 1000 };
	},
};
