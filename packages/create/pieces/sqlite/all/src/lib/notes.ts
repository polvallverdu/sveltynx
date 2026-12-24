import { openDatabaseAsync, type SQLiteDatabase } from "@sveltynx/sqlite";

export interface Note {
	id: number;
	text: string;
}

/**
 * What made the tables, step by step. To change them, add a step at the end: each phone runs the ones
 * it has not run yet. Never change a step that is in a released app.
 */
const STEPS = ["CREATE TABLE note (id INTEGER PRIMARY KEY, text TEXT NOT NULL)"];

let opened: Promise<SQLiteDatabase> | undefined;

/** The database of this phone, or of this browser. It opens once. */
function database(): Promise<SQLiteDatabase> {
	opened ??= open().catch((error) => {
		opened = undefined;
		throw error;
	});
	return opened;
}

async function open(): Promise<SQLiteDatabase> {
	const db = await openDatabaseAsync("app.db");
	await db.withTransactionAsync(async () => {
		const row = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
		const steps = STEPS.slice(row?.user_version ?? 0);
		if (!steps.length) return;
		for (const step of steps) await db.execAsync(step);
		await db.execAsync(`PRAGMA user_version = ${STEPS.length}`);
	});
	return db;
}

export async function listNotes(): Promise<Note[]> {
	const db = await database();
	return db.getAllAsync<Note>("SELECT id, text FROM note ORDER BY id DESC");
}

export async function addNote(text: string): Promise<void> {
	const db = await database();
	await db.runAsync("INSERT INTO note (text) VALUES (?)", text);
}

export async function removeNote(id: number): Promise<void> {
	const db = await database();
	await db.runAsync("DELETE FROM note WHERE id = ?", id);
}
