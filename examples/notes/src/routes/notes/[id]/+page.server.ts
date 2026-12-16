import { error, redirect } from "@sveltejs/kit";
import { save } from "#lib/server/form.ts";
import { userIn } from "#lib/server/session.ts";
import { getNote, removeNote } from "#lib/server/store.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, params }) => {
	const note = getNote(userIn(locals), params.id);
	if (!note) error(404, "There is no such note");
	return { note };
};

export const actions = {
	save,
	remove({ locals, params }) {
		removeNote(userIn(locals), params.id);
		redirect(303, "/");
	},
} satisfies Actions;
