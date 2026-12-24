import { and, eq, gt, inArray, lt, notExists } from "drizzle-orm";
import type { Database } from "./db.ts";
import { DAY, DAYS } from "./limits.ts";
import { removeAll, removeUnused, type Stores } from "./pictures.ts";
import { note, session, usage, user, verification } from "./schema.ts";

/** How much is done in one run, which has little time. The next one goes on. */
const GUESTS = 25;
const NOTES = 90;

/** Deletes what nobody comes back for. A cron trigger runs it: see `cleaner/`. */
export async function clean(db: Database, bucket: Stores["bucket"], now = Date.now()) {
	// Each day that a guest is here makes the session longer. When it ends, nobody can reach the notes.
	const alive = db
		.select({ id: session.id })
		.from(session)
		.where(and(eq(session.userId, user.id), gt(session.expiresAt, new Date(now))));
	const guests = await db
		.select({ id: user.id })
		.from(user)
		.where(
			and(eq(user.isAnonymous, true), lt(user.createdAt, new Date(now - DAY)), notExists(alive)),
		)
		.limit(GUESTS);
	for (const guest of guests) {
		await removeAll(db, bucket, guest);
		await db.delete(user).where(eq(user.id, guest.id));
	}

	const binned = await db
		.select({ id: note.id })
		.from(note)
		.where(lt(note.binned, now - DAYS.bin * DAY))
		.limit(NOTES);
	const ids = binned.map(({ id }) => id);
	if (ids.length) await db.delete(note).where(inArray(note.id, ids));

	const pictures = await removeUnused(db, bucket, now);
	await db.batch([
		db.delete(session).where(lt(session.expiresAt, new Date(now))),
		db.delete(verification).where(lt(verification.expiresAt, new Date(now))),
		db.delete(usage).where(lt(usage.day, new Date(now - 7 * DAY).toISOString().slice(0, 10))),
	]);
	return { guests: guests.length, notes: ids.length, pictures };
}
