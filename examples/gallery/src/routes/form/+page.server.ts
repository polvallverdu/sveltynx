import { fail, redirect } from "@sveltejs/kit";
import type { Actions } from "./$types";

export const actions = {
	async save({ cookies, request }) {
		const form = await request.formData();
		const name = String(form.get("name") ?? "").trim();
		const about = String(form.get("about") ?? "").trim();
		const errors: { name?: string; about?: string } = {};
		if (!name) errors.name = "Write your name";
		if (about.length < 10) errors.about = "Write at least 10 letters";
		if (errors.name || errors.about) return fail(400, { errors });
		cookies.set("name", name, { path: "/" });
		redirect(303, "/settings");
	},
	forget({ cookies }) {
		cookies.delete("name", { path: "/" });
		return { forgotten: true };
	},
} satisfies Actions;
