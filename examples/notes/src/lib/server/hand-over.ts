import { and, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Database } from "./db.ts";
import { label, note, noteLabel, picture } from "./schema.ts";

/** Gives everything a guest has to the account that the guest made, or signed in to. */
export async function handOver(db: Database, guest: string, account: string): Promise<void> {
	// Nobody has two labels with one name, so the guest's notes get the label that is there already.
	const own = alias(label, "own");
	const twice = db
		.select({ id: label.id })
		.from(label)
		.innerJoin(own, and(eq(own.name, label.name), eq(own.userId, account)))
		.where(eq(label.userId, guest));
	const same = sql`(
		SELECT ${own.id} FROM ${label} INNER JOIN ${label} ${sql.identifier("own")} ON ${own.name} = ${label.name}
		WHERE ${own.userId} = ${account} AND ${label.id} = ${noteLabel.labelId}
	)`;
	await db.batch([
		db.update(noteLabel).set({ labelId: same }).where(inArray(noteLabel.labelId, twice)),
		db.delete(label).where(inArray(label.id, twice)),
		db.update(label).set({ userId: account }).where(eq(label.userId, guest)),
		db.update(note).set({ userId: account }).where(eq(note.userId, guest)),
		db.update(picture).set({ userId: account }).where(eq(picture.userId, guest)),
	]);
}
