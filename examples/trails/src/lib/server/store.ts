/**
 * The published hikes. D1 knows which there are and whose they are, and R2 has them: `hike.json` and
 * the photos, in a folder of their own for each time that a hike is published.
 */

import { env } from "cloudflare:workers";
import { createHash, randomBytes } from "node:crypto";
import { DAYS, type PublishedHike } from "../publish.ts";
import { database } from "./database.ts";

const DAY = 24 * 60 * 60 * 1000;
/** So many visitors have to report a page before it is gone. One alone could be the owner's enemy. */
const REPORTS = 3;

const isId = (id: string) => /^[\w-]{12}$/.test(id);
const hash = (key: string) => createHash("sha256").update(key).digest("hex");

/** The folder of a hike that anyone may see now. */
async function folderOf(id: string): Promise<{ folder: string; until: number } | undefined> {
	if (!isId(id)) return undefined;
	const db = await database();
	const row = await db
		.prepare(
			"SELECT version, until FROM hike WHERE id = ?1 AND until > ?2 AND (SELECT count(*) FROM report WHERE hike = ?1) < ?3",
		)
		.bind(id, Date.now(), REPORTS)
		.first<{ version: string; until: number }>();
	return row ? { folder: `${id}/${row.version}`, until: row.until } : undefined;
}

/**
 * The hike is a `PublishedHike` as JSON. The page reads it, as SvelteKit would look at each of its 8000
 * numbers to send them, and a Worker has 10 ms for a page.
 */
export async function getPublished(
	id: string,
): Promise<{ hike: string; until: number } | undefined> {
	const found = await folderOf(id);
	const file = found && (await env.HIKES.get(`${found.folder}/hike.json`));
	return file ? { hike: await file.text(), until: found.until } : undefined;
}

/** A photo, and nothing else of the hike: its name has to be one that `readHike` lets through. */
export async function getPhoto(id: string, name: string): Promise<R2ObjectBody | undefined> {
	if (!/^photo-\d+\.jpg$/.test(name)) return undefined;
	const found = await folderOf(id);
	return found && ((await env.HIKES.get(`${found.folder}/${name}`)) ?? undefined);
}

/** The version of a hike that this key opens. A reported one too, so that its owner can remove it. */
async function versionFor(id: string, key: string): Promise<string | null> {
	if (!isId(id)) return null;
	const db = await database();
	return db
		.prepare("SELECT version FROM hike WHERE id = ? AND key_hash = ? AND until > ?")
		.bind(id, hash(key), Date.now())
		.first<string>("version");
}

async function deleteAll(prefix: string): Promise<void> {
	const { objects } = await env.HIKES.list({ prefix });
	if (objects.length) await env.HIKES.delete(objects.map(({ key }) => key));
}

export interface Receipt {
	id: string;
	key: string;
	/** Milliseconds. */
	until: number;
}

/**
 * Publishes a hike, or changes the one that `before` names. `photo` gives the bytes of one, or nothing
 * if it is no photo, and is asked for one at a time, as the memory is small. A page gets its new folder
 * only once everything is in it. If something is wrong, it stays what it was.
 */
export async function publish(
	hike: PublishedHike,
	names: readonly string[],
	photo: (name: string) => Promise<Uint8Array | undefined>,
	before?: { id: string; key: string },
): Promise<Receipt | "not yours" | "no photo"> {
	const old = before && (await versionFor(before.id, before.key));
	if (before && !old) return "not yours";
	const db = await database();
	// Nobody finds a hike by guessing: this is one of 2 to the 72nd.
	const { id, key } = before ?? {
		id: randomBytes(9).toString("base64url"),
		key: randomBytes(24).toString("base64url"),
	};
	const version = randomBytes(6).toString("base64url");
	const folder = `${id}/${version}/`;
	const until = Date.now() + DAYS * DAY;
	const text = JSON.stringify(hike);
	let bytes = text.length;
	const put: string[] = [];
	const undo = () => env.HIKES.delete(put);
	try {
		for (const name of names) {
			const content = await photo(name);
			if (!content) {
				await undo();
				return "no photo";
			}
			put.push(folder + name);
			await env.HIKES.put(folder + name, content);
			bytes += content.length;
		}
		put.push(`${folder}hike.json`);
		await env.HIKES.put(`${folder}hike.json`, text);
		const [, , done] = await db.batch([
			db.prepare("DELETE FROM hike WHERE until < ?").bind(Date.now()),
			db.prepare("DELETE FROM report WHERE hike NOT IN (SELECT id FROM hike)"),
			before
				? db
						.prepare(
							"UPDATE hike SET version = ?, bytes = ?, until = ? WHERE id = ? AND key_hash = ?",
						)
						.bind(version, bytes, until, id, hash(key))
				: db
						.prepare(
							"INSERT INTO hike (id, key_hash, version, bytes, until) VALUES (?, ?, ?, ?, ?)",
						)
						.bind(id, hash(key), version, bytes, until),
		]);
		// It was taken down while the photos were on their way.
		if (!done?.meta.changes) {
			await undo();
			return "not yours";
		}
	} catch (problem) {
		await undo();
		throw problem;
	}
	// The page is there already, so this may fail: R2 deletes what is older than 30 days by itself.
	if (old) await deleteAll(`${id}/${old}/`).catch(console.error);
	return { id, key, until };
}

export async function unpublish(id: string, key: string): Promise<boolean> {
	if (!(await versionFor(id, key))) return false;
	// The files go first. If that fails, the owner can still try again.
	await deleteAll(`${id}/`);
	const db = await database();
	await db.batch([
		db.prepare("DELETE FROM hike WHERE id = ? AND key_hash = ?").bind(id, hash(key)),
		db.prepare("DELETE FROM report WHERE hike = ?").bind(id),
	]);
	return true;
}

/** Notes what is wrong with a page. With enough of them nobody sees it any more. */
export async function report(id: string, visitor: string, reason: string): Promise<boolean> {
	if (!(await folderOf(id))) return false;
	const db = await database();
	await db
		.prepare("INSERT OR REPLACE INTO report (hike, visitor, reason, at) VALUES (?, ?, ?, ?)")
		.bind(id, visitor, reason, Date.now())
		.run();
	return true;
}
