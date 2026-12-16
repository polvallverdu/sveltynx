import { fail, redirect } from "@sveltejs/kit";
import { signIn } from "#lib/server/store.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, "/");
};

export const actions = {
	async default({ cookies, request }) {
		const form = await request.formData();
		const name = String(form.get("name") ?? "").trim();
		const password = String(form.get("password") ?? "");
		const errors: { name?: string; password?: string } = {};
		if (!name) errors.name = "Write your name";
		if (password.length < 8) errors.password = "Use at least 8 letters or numbers";
		if (Object.keys(errors).length) return fail(400, { name, errors });
		const session = signIn(name, password);
		if (!session) {
			errors.password = "That is not the password";
			return fail(400, { name, errors });
		}
		cookies.set("session", session, { path: "/", maxAge: 60 * 60 * 24 * 90 });
		redirect(303, "/");
	},
} satisfies Actions;
