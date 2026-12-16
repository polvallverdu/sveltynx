import { fail, redirect } from "@sveltejs/kit";
import { saveNote } from "./store.js";

/** The form of a note, whether it is a new one or not. */
export async function save({ locals, params, request }) {
	const form = await request.formData();
	const title = String(form.get("title") ?? "").trim();
	const body = String(form.get("body") ?? "").trim();
	const errors = {};
	if (!title) errors.title = "Give the note a title";
	if (title.length > 80) errors.title = "Use 80 letters at most";
	if (body.length > 10_000) errors.body = "The note is too long";
	if (Object.keys(errors).length) return fail(400, { errors });
	saveNote(locals.user, { id: params.id, title, body, pinned: form.get("pinned") === "on" });
	redirect(303, "/");
}
