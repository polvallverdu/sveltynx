import * as v from "valibot";

/** What the server and the app agree on. Installed apps send these too, so only add to them. */

export const PLACES = ["notes", "archive", "bin"] as const;
export type Place = (typeof PLACES)[number];

export const LONGEST_TITLE = 200;
export const LONGEST_TEXT = 50_000;
export const MOST_LABELS = 30;

/** How many notes a list gets at once. */
export const PAGE = 50;

export interface Note {
	id: string;
	title: string;
	body: string;
	pinned: boolean;
	place: Place;
	/** The ids of its labels. */
	labels: string[];
	/** Goes up with each new text, so that two devices notice each other. */
	version: number;
	/** The note that this one is the other text of. */
	twinOf: string | null;
	/** When somebody last wrote in it, in milliseconds. */
	changed: number;
}

/** A note in a list, without its text. */
export interface Row extends Omit<Note, "body"> {
	preview: string;
	picture: string | null;
	done: number;
	checks: number;
}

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

/** The answer: which note has the text now, as it may be another one. */
export interface Saved {
	id: string;
	version: number;
	twinOf: string | null;
}

/** Highlighters, by their place in the theme: `--marker-0` and so on. */
export const COLORS = ["Yellow", "Pink", "Green", "Blue", "Orange", "Violet"] as const;
export const LabelName = v.pipe(
	v.string(),
	v.trim(),
	v.nonEmpty("Give it a name"),
	v.maxLength(30),
);
export const Color = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(COLORS.length - 1));

export interface Label {
	id: string;
	name: string;
	color: number;
}
