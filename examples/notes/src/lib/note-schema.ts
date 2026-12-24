import * as v from "valibot";
import { COLORS, LONGEST_TEXT, LONGEST_TITLE, MOST_LABELS, PLACES } from "./note.ts";

/**
 * What the server takes. Installed apps send these too, so only add to them. The app only needs the
 * types, so Valibot does not get into it.
 */

export const Id = v.pipe(v.string(), v.uuid());

/** What a device sends after somebody wrote. See `server/save.ts` for what happens to it. */
export const Change = v.object({
	id: Id,
	/** The version that this was written on, or 0 for a new note. */
	base: v.pipe(v.number(), v.integer(), v.minValue(0)),
	/** A new one for each text that is sent. */
	edit: Id,
	/** The edits before it that got no answer. The server may have them all the same. */
	sent: v.pipe(v.array(Id), v.maxLength(80)),
	at: v.pipe(v.number(), v.integer(), v.minValue(0)),
	text: v.optional(
		v.object({
			title: v.pipe(v.string(), v.maxLength(LONGEST_TITLE)),
			body: v.pipe(v.string(), v.maxLength(LONGEST_TEXT)),
		}),
	),
	pinned: v.optional(v.boolean()),
	place: v.optional(v.picklist(PLACES)),
	labels: v.optional(v.pipe(v.array(Id), v.maxLength(MOST_LABELS))),
});
export type Change = v.InferOutput<typeof Change>;

export const LabelName = v.pipe(
	v.string(),
	v.trim(),
	v.nonEmpty("Give it a name"),
	v.maxLength(30),
);
export const Color = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(COLORS.length - 1));
