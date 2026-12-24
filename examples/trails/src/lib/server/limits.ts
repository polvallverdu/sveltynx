/** Anyone can publish here, so one visitor gets only so much of the website, and all of them together too. */
import { env } from "cloudflare:workers";
import { database } from "./database.ts";

/** Pages that one visitor can publish or change in a day. */
const EACH_DAY = 20;
/** Bytes of all hikes. Cloudflare's free plan has 10 GB for everything in the account. */
const ALL_HIKES = 4_000_000_000;

/** Everyone in a house with IPv6 has a few billion addresses, which begin with the same 64 bits. */
export function networkOf(address: string): string {
	if (!address.includes(":") || address.includes(".")) return address;
	const [front = "", back] = address.split("::");
	const groups = front.split(":").filter(Boolean);
	const last = back?.split(":").filter(Boolean) ?? [];
	const zeros = Array<string>(Math.max(0, 8 - groups.length - last.length)).fill("0");
	return [...groups, ...zeros, ...last]
		.slice(0, 4)
		.map((group) => Number.parseInt(group, 16).toString(16))
		.join(":");
}

/** False for who sends more than a few forms in a minute. It costs next to nothing to ask. */
export async function isCalm(address: string): Promise<boolean> {
	const { success } = await env.BURSTS.limit({ key: networkOf(address) });
	return success;
}

const today = () => new Date().toISOString().slice(0, 10);

/**
 * A name for a visitor that nobody can turn back into an address: each day has a random salt, which
 * is deleted after it.
 */
export async function visitorOf(address: string): Promise<string> {
	const db = await database();
	const day = today();
	const [, , row] = await db.batch<{ salt: string }>([
		db.prepare("DELETE FROM day WHERE day < ?").bind(day),
		db.prepare("DELETE FROM visit WHERE day < ?").bind(day),
		db
			.prepare(
				"INSERT INTO day (day, salt) VALUES (?, ?) ON CONFLICT DO UPDATE SET day = day RETURNING salt",
			)
			.bind(day, crypto.randomUUID()),
	]);
	const text = `${row?.results[0]?.salt} ${networkOf(address)}`;
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return Buffer.from(hash).toString("base64url");
}

/** Says why this visitor cannot publish now, and counts it otherwise. */
export async function whyNot(visitor: string, each = EACH_DAY, all = ALL_HIKES) {
	const db = await database();
	const [counted, sum] = await db.batch<{ count: number }>([
		db
			.prepare(
				"INSERT INTO visit (visitor, day, count) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count",
			)
			.bind(visitor, today()),
		db.prepare("SELECT total(bytes) AS count FROM hike WHERE until > ?").bind(Date.now()),
	]);
	if ((counted?.results[0]?.count ?? 0) > each) {
		return "That is enough for one day. You can publish again tomorrow.";
	}
	if ((sum?.results[0]?.count ?? 0) > all) {
		return "The website is full. Old hikes go every day, so try again tomorrow.";
	}
	return undefined;
}
