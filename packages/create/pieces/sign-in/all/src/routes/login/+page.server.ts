import { type Cookies, fail, redirect } from "@sveltejs/kit";
import {
	checkPassword,
	createAccount,
	SESSION_AGE,
	startSession,
	type User,
} from "#lib/server/accounts.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => {
	if (locals.user) redirect(303, "/account");
};

async function read(request: Request) {
	const form = await request.formData();
	const name = String(form.get("name") ?? "").trim();
	const password = String(form.get("password") ?? "");
	const errors: { name?: string; password?: string } = {};
	if (!name) errors.name = "Write your name";
	if (name.length > 40) errors.name = "Use 40 letters at most";
	if (password.length < 8) errors.password = "Use at least 8 letters or numbers";
	return { name, password, errors, isWrong: Object.keys(errors).length > 0 };
}

function open(cookies: Cookies, user: User): never {
	cookies.set("session", startSession(user), { path: "/", maxAge: SESSION_AGE });
	redirect(303, "/account");
}

export const actions = {
	async signIn({ cookies, request }) {
		const { name, password, errors, isWrong } = await read(request);
		if (isWrong) return fail(400, { errors });
		const user = await checkPassword(name, password);
		if (!user) {
			errors.password = "The name or the password is wrong";
			return fail(400, { errors });
		}
		open(cookies, user);
	},
	async signUp({ cookies, request }) {
		const { name, password, errors, isWrong } = await read(request);
		if (isWrong) return fail(400, { errors });
		if (!(await createAccount(name, password))) {
			errors.name = "Somebody has this name already";
			return fail(400, { errors });
		}
		open(cookies, { name });
	},
} satisfies Actions;
