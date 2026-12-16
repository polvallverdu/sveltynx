import { error, redirect } from "@sveltejs/kit";
import { save } from "#lib/server/form.js";
import { getNote, removeNote } from "#lib/server/store.js";

export function load({ locals, params }) {
	const note = getNote(locals.user, params.id);
	if (!note) error(404, "There is no such note");
	return { note };
}

export const actions = {
	save,
	remove({ locals, params }) {
		removeNote(locals.user, params.id);
		redirect(303, "/");
	},
};
