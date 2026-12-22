import { error } from "@sveltejs/kit";
import { openDatabaseAsync, type SQLiteDatabase } from "@sveltynx/sqlite";
import { browser } from "$app/env";
import type { Hike, HikeSummary } from "./hike.ts";
import { sampleHikes } from "./samples/hikes.ts";

/** What a page's `load` depends on, so `invalidate(HIKES)` shows a change on every open screen. */
export const HIKES = "trails:hikes";

type Row = Omit<HikeSummary, "profile" | "simulated"> & { profile: string; simulated: number };
type FullRow = Row & { points: string; photos: string };

const SUMMARY = "id, title, startedAt, seconds, meters, ascent, profile, cover, simulated";

let opening: Promise<SQLiteDatabase> | undefined;

/** The journal is a file on the phone. On the website SQLite runs in the browser. */
function database(): Promise<SQLiteDatabase> {
	opening ??= open().catch((problem) => {
		opening = undefined;
		console.error(problem);
		// The likely one, and only in a browser: one tab at a time can have the database.
		error(
			503,
			"The journal could not be opened. If Trails is open in another tab, close that one and reload.",
		);
	});
	return opening;
}

async function open(): Promise<SQLiteDatabase> {
	const db = await openDatabaseAsync("trails.db");
	const version = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
	if (version?.user_version) return db;
	await db.withTransactionAsync(async () => {
		await db.execAsync(`
			CREATE TABLE hike (
				id TEXT PRIMARY KEY,
				title TEXT NOT NULL,
				startedAt INTEGER NOT NULL,
				seconds INTEGER NOT NULL,
				meters INTEGER NOT NULL,
				ascent INTEGER NOT NULL,
				profile TEXT NOT NULL,
				cover TEXT,
				simulated INTEGER NOT NULL,
				points TEXT NOT NULL,
				photos TEXT NOT NULL
			);
			CREATE INDEX hike_by_time ON hike (startedAt DESC);
			PRAGMA user_version = 1;
		`);
		for (const hike of sampleHikes()) await insert(db, hike);
	});
	return db;
}

const insert = (db: SQLiteDatabase, hike: Hike) =>
	db.runAsync(
		`INSERT INTO hike (${SUMMARY}, points, photos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		hike.id,
		hike.title,
		hike.startedAt,
		Math.round(hike.seconds),
		hike.meters,
		hike.ascent,
		JSON.stringify(hike.profile),
		hike.cover,
		hike.simulated ? 1 : 0,
		JSON.stringify(hike.points),
		JSON.stringify(hike.photos),
	);

const readSummary = (row: Row): HikeSummary => ({
	...row,
	profile: JSON.parse(row.profile),
	simulated: row.simulated === 1,
});

/** The server has no journal of anyone, so it draws the one that every new visitor starts with. */
export async function listHikes(): Promise<HikeSummary[]> {
	if (!browser) return sampleHikes();
	const db = await database();
	const rows = await db.getAllAsync<Row>(`SELECT ${SUMMARY} FROM hike ORDER BY startedAt DESC`);
	return rows.map(readSummary);
}

export async function getHike(id: string): Promise<Hike | undefined> {
	if (!browser) return sampleHikes().find((hike) => hike.id === id);
	const db = await database();
	const row = await db.getFirstAsync<FullRow>("SELECT * FROM hike WHERE id = ?", id);
	if (!row) return undefined;
	return { ...readSummary(row), points: JSON.parse(row.points), photos: JSON.parse(row.photos) };
}

export async function saveHike(hike: Hike): Promise<void> {
	await insert(await database(), hike);
}

export async function renameHike(id: string, title: string): Promise<void> {
	const db = await database();
	await db.runAsync("UPDATE hike SET title = ? WHERE id = ?", title, id);
}

export async function deleteHike(id: string): Promise<void> {
	const db = await database();
	await db.runAsync("DELETE FROM hike WHERE id = ?", id);
}
