import { env } from "cloudflare:workers";
import { error, redirect } from "@sveltejs/kit";
import type { Handle } from "@sveltejs/kit/hooks";
import { sequence } from "@sveltejs/kit/hooks";
import { auth } from "#lib/server/auth.ts";
import { address, isAllowed } from "#lib/server/visitor.ts";
import { building } from "$app/env";

const HEADERS = {
	"x-content-type-options": "nosniff",
	"x-frame-options": "DENY",
	"referrer-policy": "strict-origin-when-cross-origin",
	"permissions-policy": "camera=(self), geolocation=(), microphone=(), payment=()",
	"cross-origin-opener-policy": "same-origin",
	"strict-transport-security": "max-age=31536000",
};

const headers: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
	// What the server says is about one person.
	if (!response.headers.has("cache-control"))
		response.headers.set("cache-control", "private, no-store");
	return response;
};

/** The parts of Better Auth that a browser visits by itself. Everything else is a remote function. */
const GITHUB = /^\/api\/auth\/(callback\/github|error)$/;
const SCHEME = "sveltynx-notes";

/** Finds out who asks, and sends those that nobody knows to `/welcome`. */
const session: Handle = async ({ event, resolve }) => {
	if (building) return resolve(event);
	if (!(await isAllowed(env.REQUESTS, address())))
		error(429, "That was a lot at once. Wait a minute");

	const { origin, pathname, search } = event.url;
	event.locals.origin = origin;
	if (GITHUB.test(pathname)) {
		// A login that the app started ends in the phone's browser. This hands it to the app.
		const isStarted = event.cookies.getAll().some(({ name }) => name.endsWith("better-auth.state"));
		if (!isStarted) {
			const location = `${SCHEME}:/${pathname}${search}`;
			return new Response(null, { status: 302, headers: { location } });
		}
		return auth().handler(event.request);
	}

	// Without a cookie there is nobody to look for.
	if (event.cookies.getAll().length) {
		const found = await auth().api.getSession({ headers: event.request.headers });
		event.locals.user = found?.user;
		event.locals.session = found?.session;
	}
	const { id } = event.route;
	if (!event.locals.user && id?.startsWith("/(app)")) redirect(303, "/welcome");
	return resolve(event);
};

export const handle = sequence(headers, session);
