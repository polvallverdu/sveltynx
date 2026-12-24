import { sql } from "drizzle-orm";
import type { Database } from "./db.ts";
import { usage } from "./schema.ts";

const MB = 1024 * 1024;

/** What one person can keep. It is more for an account than for a guest. */
export const limitsOf = (user: { isAnonymous?: boolean | null }) =>
	user.isAnonymous ? { notes: 100, pictures: 10 * MB } : { notes: 5_000, pictures: 100 * MB };

/** The largest picture that is taken. It is kept a lot smaller. */
export const LARGEST_PICTURE = 10 * MB;

/** What everybody together can do in a day. A flood ends here, and not on the bill. */
export const DAILY = { guests: 1_000, accounts: 500, pictures: 500 * MB };

/** How many guests and accounts one address makes in a day, so that nobody uses up what is for all. */
export const PER_ADDRESS = 20;

/** How long a login lasts without a visit, a note stays in the bin, and a picture that no note shows. */
export const DAYS = { session: 30, bin: 30, picture: 1 };
export const DAY = 24 * 60 * 60 * 1000;

/** Counts something for today. Gives `false` if that would be too much, and then does not count it. */
export async function count(
	db: Database,
	what: string,
	amount: number,
	most: number,
): Promise<boolean> {
	const day = new Date().toISOString().slice(0, 10);
	const rows = await db
		.insert(usage)
		.values({ day, what, amount })
		.onConflictDoUpdate({
			target: [usage.day, usage.what],
			set: { amount: sql`${usage.amount} + ${amount}` },
			setWhere: sql`${usage.amount} + ${amount} <= ${most}`,
		})
		.returning();
	return rows.length > 0;
}
