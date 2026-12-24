import { env } from "cloudflare:workers";

// Everything in here is gone after 30 days, so it needs no migrations: a new column can be a new table.
// An app that keeps what people wrote wants those of D1, in files.
const TABLES = [
	`CREATE TABLE IF NOT EXISTS hike (
		id TEXT PRIMARY KEY,
		-- The website does not keep the key itself, so nobody can read it there.
		key_hash TEXT NOT NULL,
		-- The folder in R2 with what the page shows now.
		version TEXT NOT NULL,
		bytes INTEGER NOT NULL,
		-- Milliseconds. The page is gone after this.
		until INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS report (
		hike TEXT NOT NULL,
		visitor TEXT NOT NULL,
		reason TEXT NOT NULL,
		at INTEGER NOT NULL,
		PRIMARY KEY (hike, visitor)
	)`,
	// limits.ts has what these are for.
	"CREATE TABLE IF NOT EXISTS day (day TEXT PRIMARY KEY, salt TEXT NOT NULL)",
	"CREATE TABLE IF NOT EXISTS visit (visitor TEXT PRIMARY KEY, day TEXT NOT NULL, count INTEGER NOT NULL)",
];

// Not the promise: a Worker cannot wait for what another request has started.
let hasTables = false;

export async function database(): Promise<D1Database> {
	if (!hasTables) await env.DB.batch(TABLES.map((table) => env.DB.prepare(table)));
	hasTables = true;
	return env.DB;
}
