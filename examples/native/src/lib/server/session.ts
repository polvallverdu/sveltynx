import { randomBytes } from "node:crypto";
import type { Cookies } from "@sveltejs/kit";

/** The users who are signed in. Your app keeps this in its database. */
const sessions = new Map<string, { name: string; email: string }>();
const COOKIE = "session";

export function startSession(cookies: Cookies, user: { name: string; email: string }) {
	const id = randomBytes(24).toString("base64url");
	sessions.set(id, user);
	// `httpOnly` and `secure` are what SvelteKit does without being asked.
	cookies.set(COOKIE, id, { path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export const userOf = (cookies: Cookies) => sessions.get(cookies.get(COOKIE) ?? "") ?? null;

export function endSession(cookies: Cookies) {
	sessions.delete(cookies.get(COOKIE) ?? "");
	cookies.delete(COOKIE, { path: "/" });
}
