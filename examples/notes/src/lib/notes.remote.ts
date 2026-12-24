import { userIn } from "#lib/server/session.ts";
import { listNotes } from "#lib/server/store.ts";
import { getRequestEvent, query } from "$app/server";

/** A part of the user's notes: those with a text in them, or those after the ones the app has. */
export const findNotes = query("unchecked", (wanted: { text?: string; after?: number }) => {
	// Anyone can call this with anything. A schema of Zod or Valibot in place of "unchecked" is safer.
	const { notes } = listNotes(userIn(getRequestEvent().locals), {
		query: String(wanted.text ?? ""),
		after: Number(wanted.after) || 0,
	});
	return notes;
});
