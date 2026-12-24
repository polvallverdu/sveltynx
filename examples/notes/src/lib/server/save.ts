import { and, count, eq, inArray, notInArray, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Place, Saved } from "../note.ts";
import type { Change } from "../note-schema.ts";
import { glance, picturesIn } from "../text.ts";
import type { Database } from "./db.ts";
import { limitsOf } from "./limits.ts";
import { label, note, noteLabel, notePicture, picture } from "./schema.ts";

export interface Owner {
	id: string;
	isAnonymous?: boolean | null;
}

/** A statement of D1 has room for 100 values. */
const MOST_PICTURES = 60;

/** A reason that the person can do something about. */
export class Refused extends Error {}

/**
 * Keeps what a device sent. No text is ever lost:
 *
 * - If the note has a newer text from elsewhere, both stay. The one that came now becomes a note of
 *   its own, its twin.
 * - A device that got no answer sends its text again, perhaps with more in it. `sent` has the edits
 *   that it did not hear about, so its own text is not taken for somebody else's.
 * - Writing in a note that was deleted elsewhere brings it back.
 */
export async function save(db: Database, owner: Owner, change: Change): Promise<Saved> {
	// Two requests can meet between reading and writing. The one that comes second looks again.
	for (let attempt = 0; attempt < 4; attempt++) {
		const saved = await trySave(db, owner, change);
		if (saved) return saved;
	}
	throw new Error("The note changed too often");
}

const summary = { id: note.id, version: note.version, twinOf: note.twinOf };
const own = {
	...summary,
	userId: note.userId,
	edit: note.edit,
	title: note.title,
	body: note.body,
	place: note.place,
};

async function trySave(db: Database, owner: Owner, change: Change): Promise<Saved | undefined> {
	const { text, edit } = change;
	const known = [edit, ...change.sent];
	// A twin has the id of the edit that made it. So an earlier try is found, wherever it went.
	const found = await db
		.select(own)
		.from(note)
		.where(inArray(note.id, [change.id, ...(text ? known : [])]));
	const old = found.find(({ id }) => id === change.id);
	if (found.some(({ userId }) => userId !== owner.id)) throw new Refused("There is no such note");

	if (!text) {
		// Only its label or its place changes. If the note is gone, there is nothing to do.
		if (old) await update(db, owner, change, undefined, old);
		return { id: change.id, version: old?.version ?? change.base, twinOf: old?.twinOf ?? null };
	}
	if (!found.length) return insert(db, owner, change, text, null);

	const done = found.find(
		(it) => it.id === edit || (it.title === text.title && it.body === text.body),
	);
	if (done) {
		await update(db, owner, { ...change, id: done.id }, undefined, done);
		return { id: done.id, version: done.version, twinOf: done.twinOf };
	}
	const isMine = (it: (typeof found)[number]) =>
		known.includes(it.edit) || (it === old && it.version === change.base);
	const mine = found.find(isMine);
	if (mine) {
		const isDone = await update(db, owner, { ...change, id: mine.id }, text, mine);
		return isDone ? { id: mine.id, version: mine.version + 1, twinOf: mine.twinOf } : undefined;
	}
	// Somebody else wrote in it.
	return insert(db, owner, { ...change, id: edit }, text, change.id);
}

type Text = NonNullable<Change["text"]>;

/** The time on the device, if it can be true. */
const changedAt = ({ at }: Change) => Math.min(at, Date.now());
const placed = (place: Place) => ({ place, binned: place === "bin" ? Date.now() : null });

async function insert(
	db: Database,
	owner: Owner,
	change: Change,
	text: Text,
	twinOf: string | null,
): Promise<Saved | undefined> {
	const [notes] = await db.select({ n: count() }).from(note).where(eq(note.userId, owner.id));
	const most = limitsOf(owner).notes;
	if (notes && notes.n >= most) {
		throw new Refused(`There is room for ${most} notes. Delete some, and empty the bin`);
	}
	const { id, edit, pinned = false } = change;
	const rows = await db
		.insert(note)
		.values({
			id,
			userId: owner.id,
			...text,
			glance: glance(text),
			...placed(change.place ?? "notes"),
			pinned,
			edit,
			twinOf,
			changed: changedAt(change),
		})
		.onConflictDoNothing()
		.returning(summary);
	if (!rows[0]) return undefined;
	const labels = twinOf ? await labelsOf(db, twinOf) : [];
	await run(db, belongings(db, owner, id, { ...change, labels: change.labels ?? labels }));
	return rows[0];
}

async function update(
	db: Database,
	owner: Owner,
	change: Change,
	text: Text | undefined,
	old: { version: number; place: Place },
): Promise<boolean> {
	const { id, edit, pinned } = change;
	const isIt = and(eq(note.id, id), eq(note.userId, owner.id));
	// Whoever writes in a note does not want it in the bin.
	const place = change.place ?? (text && old.place === "bin" ? "notes" : undefined);
	const moved = place && placed(place);
	if (text) {
		const changed = changedAt(change);
		const rows = await db
			.update(note)
			.set({
				...text,
				glance: glance(text),
				edit,
				version: old.version + 1,
				changed,
				pinned,
				...moved,
			})
			.where(and(isIt, eq(note.version, old.version)))
			.returning({ id: note.id });
		if (!rows.length) return false;
	} else if (pinned !== undefined || moved) {
		await db
			.update(note)
			.set({ pinned, ...moved })
			.where(isIt);
	}
	await run(db, belongings(db, owner, id, change));
	return true;
}

const labelsOf = async (db: Database, id: string) =>
	(await db.select().from(noteLabel).where(eq(noteLabel.noteId, id))).map(({ labelId }) => labelId);

/** The labels and pictures of a note. Only the owner's own can be on it. */
function belongings(db: Database, owner: Owner, noteId: string, change: Change) {
	const work: BatchItem<"sqlite">[] = [];
	const { labels, text } = change;
	if (labels) {
		const all = eq(noteLabel.noteId, noteId);
		work.push(db.delete(noteLabel).where(and(all, notInArray(noteLabel.labelId, labels))));
		if (labels.length) {
			const mine = and(eq(label.userId, owner.id), inArray(label.id, labels));
			work.push(
				db
					.insert(noteLabel)
					.select(
						db
							.select({ noteId: sql<string>`${noteId}`.as("noteId"), labelId: label.id })
							.from(label)
							.where(mine),
					)
					.onConflictDoNothing(),
			);
		}
	}
	if (text) {
		const pictures = picturesIn(text.body).slice(0, MOST_PICTURES);
		const all = eq(notePicture.noteId, noteId);
		work.push(db.delete(notePicture).where(and(all, notInArray(notePicture.pictureId, pictures))));
		if (pictures.length) {
			const mine = and(eq(picture.userId, owner.id), inArray(picture.id, pictures));
			work.push(
				db
					.insert(notePicture)
					.select(
						db
							.select({ noteId: sql<string>`${noteId}`.as("noteId"), pictureId: picture.id })
							.from(picture)
							.where(mine),
					)
					.onConflictDoNothing(),
			);
		}
	}
	return work;
}

async function run(db: Database, [first, ...rest]: BatchItem<"sqlite">[]): Promise<void> {
	if (first) await db.batch([first, ...rest]);
}
