import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { type Note, PAGE, type Place, type Row } from "../note.ts";
import type { Database } from "./db.ts";
import type { Owner } from "./save.ts";
import { label, note, noteLabel } from "./schema.ts";

export interface Wanted {
	place: Place;
	/** The id of a label. */
	label?: string;
	/** The last note that the list has. */
	after?: { pinned: boolean; changed: number; id: string };
}

/** The labels of the note in the row, without a second question to the database. */
const labels = sql<string[]>`(
	SELECT json_group_array(${noteLabel.labelId}) FROM ${noteLabel} WHERE ${noteLabel.noteId} = ${note.id}
)`.mapWith((text: string) => JSON.parse(text));

const columns = {
	id: note.id,
	glance: note.glance,
	pinned: note.pinned,
	place: note.place,
	version: note.version,
	twinOf: note.twinOf,
	changed: note.changed,
	labels,
};
const toRow = ({ glance, ...rest }: Omit<Row, "title"> & { glance: Partial<Row> }) =>
	({ ...rest, ...glance }) as Row;

export async function list(db: Database, owner: Owner, wanted: Wanted): Promise<Row[]> {
	const { place, after } = wanted;
	const rows = await db
		.select(columns)
		.from(note)
		.where(
			and(
				eq(note.userId, owner.id),
				eq(note.place, place),
				wanted.label
					? inArray(
							note.id,
							db
								.select({ id: noteLabel.noteId })
								.from(noteLabel)
								.where(eq(noteLabel.labelId, wanted.label)),
						)
					: undefined,
				after &&
					or(
						lt(note.pinned, after.pinned),
						and(eq(note.pinned, after.pinned), lt(note.changed, after.changed)),
						and(
							eq(note.pinned, after.pinned),
							eq(note.changed, after.changed),
							lt(note.id, after.id),
						),
					),
			),
		)
		.orderBy(desc(note.pinned), desc(note.changed), desc(note.id))
		.limit(PAGE);
	return rows.map(toRow as never);
}

export async function read(db: Database, owner: Owner, id: string): Promise<Note | null> {
	const { glance: _, ...rest } = columns;
	const [found] = await db
		.select({ ...rest, title: note.title, body: note.body })
		.from(note)
		.where(and(eq(note.id, id), eq(note.userId, owner.id)));
	return found ?? null;
}

/** What `snippet` puts around a word that was found. No keyboard has them. */
const [START, END] = ["\u0002", "\u0003"];

export interface Found extends Row {
	/** Where the words are, in parts. Those that were looked for are marked. */
	parts: { text: string; isMatch: boolean }[];
}

/** Finds the notes that have all the words, or words that start so, wherever the notes are. */
export async function search(db: Database, owner: Owner, text: string): Promise<Found[]> {
	const words =
		text
			.normalize("NFC")
			.match(/[\p{L}\p{N}\p{M}]+/gu)
			?.slice(0, 8) ?? [];
	if (!words.length) return [];
	// The owner goes first, and only letters and digits come from outside.
	const asked = `userId : "${owner.id.replace(/"/g, "")}" AND {title body} : (${words
		.map((word) => `"${word.slice(0, 50)}"*`)
		.join(" AND ")})`;
	const rows = await db
		.select({
			...columns,
			snippet: sql<string>`snippet(note_search, 1, ${START}, ${END}, '…', 14)`,
		})
		.from(sql`note_search`)
		.innerJoin(note, sql`${note.number} = note_search.rowid`)
		.where(and(sql`note_search MATCH ${asked}`, eq(note.userId, owner.id)))
		// A word in the title counts for more.
		.orderBy(sql`bm25(note_search, 6, 1, 0)`)
		.limit(PAGE);
	return rows.map(({ snippet, ...row }) => ({ ...toRow(row as never), parts: split(snippet) }));
}

function split(snippet: string): Found["parts"] {
	return snippet
		.replace(/- \[[ xX]\] |!\[\d+x\d+\]\([^)]*\)/g, "")
		.replace(/\s+/g, " ")
		.split(START)
		.flatMap((part, index) => {
			if (!index) return [{ text: part, isMatch: false }];
			const [match = "", rest = ""] = part.split(END);
			return [
				{ text: match, isMatch: true },
				{ text: rest, isMatch: false },
			];
		})
		.filter((part) => part.text);
}

/** Deletes a note that is in the bin, or all of them. Their pictures go with the next cleaning. */
export async function forget(db: Database, owner: Owner, id?: string): Promise<void> {
	const binned = and(eq(note.userId, owner.id), eq(note.place, "bin"));
	await db.delete(note).where(id ? and(binned, eq(note.id, id)) : binned);
}

export const labelsOf = (db: Database, owner: Owner) =>
	db
		.select({ id: label.id, name: label.name, color: label.color })
		.from(label)
		.where(eq(label.userId, owner.id))
		.orderBy(sql`${label.name} COLLATE NOCASE`);
