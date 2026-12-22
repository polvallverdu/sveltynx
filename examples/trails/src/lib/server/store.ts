/** The published hikes, each in a folder of its own: `hike.json` and its photos. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { PublishedHike } from "../publish.ts";

const DATA = process.env.DATA_DIR ?? "data";

interface Stored {
	hike: PublishedHike;
	/** The website does not keep the key, so nobody can read it there. */
	keyHash: string;
}

const isId = (id: string) => /^[\w-]{12}$/.test(id);
const hash = (key: string) => createHash("sha256").update(key).digest();
const fileOf = (id: string, name: string) => path.join(DATA, id, name);

async function read(id: string): Promise<Stored | undefined> {
	if (!isId(id)) return undefined;
	try {
		return JSON.parse(await fs.readFile(fileOf(id, "hike.json"), "utf8"));
	} catch {
		return undefined;
	}
}

export const getPublished = async (id: string): Promise<PublishedHike | undefined> =>
	(await read(id))?.hike;

async function owns(id: string, key: string): Promise<boolean> {
	const stored = await read(id);
	return !!stored && timingSafeEqual(hash(key), Buffer.from(stored.keyHash, "hex"));
}

/** Gives nothing if `before` names a hike that this key does not open. */
export async function publish(
	hike: PublishedHike,
	photos: ReadonlyMap<string, Uint8Array>,
	before?: { id: string; key: string },
): Promise<{ id: string; key: string } | undefined> {
	if (before && !(await owns(before.id, before.key))) return undefined;
	// Nobody finds a hike by guessing: this is one of 2 to the 72nd.
	const { id, key } = before ?? {
		id: randomBytes(9).toString("base64url"),
		key: randomBytes(24).toString("base64url"),
	};
	await fs.rm(path.join(DATA, id), { recursive: true, force: true });
	await fs.mkdir(path.join(DATA, id), { recursive: true });
	for (const [name, bytes] of photos) await fs.writeFile(fileOf(id, name), bytes);
	const stored: Stored = { hike, keyHash: hash(key).toString("hex") };
	await fs.writeFile(fileOf(id, "hike.json"), JSON.stringify(stored));
	return { id, key };
}

export async function unpublish(id: string, key: string): Promise<boolean> {
	if (!(await owns(id, key))) return false;
	await fs.rm(path.join(DATA, id), { recursive: true, force: true });
	return true;
}

/** A photo that the hike names, so nothing else in the folder can be asked for. */
export async function getPhoto(id: string, name: string): Promise<Uint8Array | undefined> {
	const hike = await getPublished(id);
	if (!hike?.photos.some((photo) => photo.name === name)) return undefined;
	return fs.readFile(fileOf(id, name)).catch(() => undefined);
}
