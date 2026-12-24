/** What a note is, for the server and the app. */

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

/** The answer: which note has the text now, as it may be another one. */
export interface Saved {
	id: string;
	version: number;
	twinOf: string | null;
}

/** Highlighters, by their place in the theme: `--marker-0` and so on. */
export const COLORS = ["Yellow", "Pink", "Green", "Blue", "Orange", "Violet"] as const;

export interface Label {
	id: string;
	name: string;
	color: number;
}
