import { error } from "@sveltejs/kit";
import { openDatabaseAsync, type SQLiteDatabase } from "@sveltynx/sqlite";
import { device } from "sveltynx/device";
import { browser } from "$app/env";
import { forget } from "./files.ts";
import type { Hike, HikeSummary } from "./hike.ts";
import type { Published } from "./publish.ts";
import { sampleHikes } from "./samples/hikes.ts";

/** What a page's `load` depends on, so `invalidate(HIKES)` shows a change on every open screen. */
export const HIKES = "trails:hikes";

type Row = Omit<HikeSummary, "profile" | "simulated"> & { profile: string; simulated: number };
type FullRow = Row & { points: string; photos: string; notes: string; published: string | null };

const SUMMARY = "id, title, startedAt, seconds, meters, ascent, profile, cover, simulated";

let opening: Promise<SQLiteDatabase> | undefined;
/** False in a browser that gives no place for files, such as some private windows. */
let isKept = true;

/** The journal is a file on the phone. On the website SQLite runs in the browser. */
export function database(): Promise<SQLiteDatabase> {
	opening ??= open().catch((problem) => {
		opening = undefined;
		console.error(problem);
		error(503, "The journal could not be opened. Close Trails and open it again.");
	});
	return opening;
}

/** Whether the journal is still here tomorrow. */
export async function keepsJournal(): Promise<boolean> {
	if (browser) await database();
	return isKept;
}

async function openFile(): Promise<SQLiteDatabase> {
	try {
		return await openDatabaseAsync("trails.db");
	} catch (problem) {
		// Another tab may have it for a moment. That is no reason to start an empty one.
		if (device.platform !== "web" || (await hasPlace())) throw problem;
		isKept = false;
		return openDatabaseAsync(":memory:");
	}
}

const hasPlace = () =>
	navigator.storage?.getDirectory?.().then(
		() => true,
		() => false,
	) ?? false;

async function open(): Promise<SQLiteDatabase> {
	const db = await openFile();
	// The task that records in the background has a connection of its own, and the two may meet.
	await db.execAsync("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000");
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
				photos TEXT NOT NULL,
				notes TEXT NOT NULL,
				published TEXT
			);
			CREATE INDEX hike_by_time ON hike (startedAt DESC);
			-- The hike that is being recorded, if there is one. recording.ts has the rest.
			CREATE TABLE recording (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				startedAt INTEGER NOT NULL,
				simulated INTEGER NOT NULL,
				walked REAL NOT NULL,
				resumedAt INTEGER,
				seenAt INTEGER NOT NULL
			);
			CREATE TABLE track (
				id INTEGER PRIMARY KEY,
				latitude REAL NOT NULL,
				longitude REAL NOT NULL,
				elevation REAL NOT NULL,
				seconds REAL NOT NULL,
				meters REAL NOT NULL,
				ascent REAL NOT NULL,
				low REAL NOT NULL
			);
			CREATE TABLE moment (
				name TEXT PRIMARY KEY,
				kind TEXT NOT NULL,
				seconds REAL NOT NULL,
				latitude REAL NOT NULL,
				longitude REAL NOT NULL
			);
			PRAGMA user_version = 1;
		`);
		for (const hike of sampleHikes()) await insert(db, hike);
	});
	return db;
}

export const insert = (db: SQLiteDatabase, hike: Hike) =>
	db.runAsync(
		`INSERT INTO hike (${SUMMARY}, points, photos, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
		JSON.stringify(hike.notes),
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
	return {
		...readSummary(row),
		points: JSON.parse(row.points),
		photos: JSON.parse(row.photos),
		notes: JSON.parse(row.notes),
		published: row.published ? JSON.parse(row.published) : undefined,
	};
}

/** Remembers where the hike is on the website, or that it is not there any more. */
export async function setPublished(id: string, published?: Published): Promise<void> {
	const db = await database();
	const text = published ? JSON.stringify(published) : null;
	await db.runAsync("UPDATE hike SET published = ? WHERE id = ?", text, id);
}

export async function renameHike(id: string, title: string): Promise<void> {
	const db = await database();
	await db.runAsync("UPDATE hike SET title = ? WHERE id = ?", title, id);
}

export async function deleteHike({ id, photos, notes }: Hike): Promise<void> {
	const db = await database();
	await db.runAsync("DELETE FROM hike WHERE id = ?", id);
	for (const { name } of [...photos, ...notes]) forget(name);
}
