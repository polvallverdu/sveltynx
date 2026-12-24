import { env } from "cloudflare:workers";
import { error } from "@sveltejs/kit";
import { getRequestEvent } from "$app/server";
import type { User } from "./auth.ts";
import { connect, type Database } from "./db.ts";

/** Who asks, or an end to the request. Everything that belongs to somebody starts with this. */
export function signedIn(): { user: User; db: Database } {
	const { user } = getRequestEvent().locals;
	if (!user) error(401, "Sign in first");
	return { user, db: connect(env.DB) };
}

/** The address of who asks. A home has as many IPv6 addresses as it likes, so only the first half counts. */
export function address(): string {
	let ip = "";
	try {
		ip = getRequestEvent().getClientAddress() ?? "";
	} catch {
		// On your own computer nobody says it.
	}
	return ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip || "local";
}

/** Whether that was not too often. */
export const isAllowed = async (limit: RateLimit, key: string) =>
	(await limit.limit({ key })).success;
