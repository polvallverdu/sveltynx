import { env } from "cloudflare:workers";
import { invalid, redirect } from "@sveltejs/kit";
import { isAPIError } from "better-auth/api";
import * as v from "valibot";
import { BETTER_AUTH_SECRET } from "$app/env/private";
import { command, form, getRequestEvent, query } from "$app/server";
import { auth } from "./server/auth.ts";
import { connect } from "./server/db.ts";
import { count, DAILY, PER_ADDRESS } from "./server/limits.ts";
import { addStarters } from "./server/starters.ts";
import { address, isAllowed, signedIn } from "./server/visitor.ts";

const Email = v.pipe(v.string(), v.trim(), v.toLowerCase(), v.email("Write an email address"));
const Password = v.pipe(
	v.string(),
	v.minLength(10, "Take at least 10 letters"),
	v.maxLength(128, "That is too long"),
);

/**
 * Counts a new guest or account, for the limits of a day. The address is only kept as a hash that
 * changes each day, and not for long.
 */
async function countNew(what: "guests" | "accounts"): Promise<void> {
	if (!(await isAllowed(env.SIGN_INS, address()))) invalid("Too many tries. Wait a minute");
	const db = connect(env.DB);
	const day = new Date().toISOString().slice(0, 10);
	const text = new TextEncoder().encode(`${day} ${address()} ${BETTER_AUTH_SECRET}`);
	const hash = btoa(
		String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", text))),
	);
	const isFine =
		(await count(db, `new ${hash}`, 1, PER_ADDRESS)) && (await count(db, what, 1, DAILY[what]));
	if (!isFine) invalid("That is all for today. Come back tomorrow");
}

/** Runs a part of Better Auth, and says in the form what it does not like. */
async function attempt<Answer>(run: (headers: Headers) => Promise<Answer>): Promise<Answer> {
	if (!(await isAllowed(env.SIGN_INS, address()))) invalid("Too many tries. Wait a minute");
	try {
		return await run(getRequestEvent().request.headers);
	} catch (error) {
		if (isAPIError(error) && error.statusCode < 500) invalid(error.message);
		throw error;
	}
}

export const signIn = form(
	v.object({ email: Email, _password: v.string() }),
	async ({ email, _password: password }) => {
		await attempt((headers) => auth().api.signInEmail({ body: { email, password }, headers }));
		redirect(303, "/");
	},
);

/** Also for a guest, who keeps the notes. */
export const signUp = form(
	v.object({
		name: v.pipe(v.string(), v.trim(), v.nonEmpty("Write your name"), v.maxLength(60)),
		email: Email,
		_password: Password,
	}),
	async ({ name, email, _password: password }) => {
		await countNew("accounts");
		const body = { name, email, password };
		await attempt((headers) => auth().api.signUpEmail({ body, headers }));
		redirect(303, "/");
	},
);

/** Lets someone in without an account, with a few notes to start with. */
export const tryIt = form(async () => {
	const { locals } = getRequestEvent();
	if (locals.user) redirect(303, "/");
	await countNew("guests");
	const guest = await attempt((headers) => auth().api.signInAnonymous({ headers }));
	if (guest) await addStarters(connect(env.DB), { id: guest.user.id, isAnonymous: true });
	redirect(303, "/");
});

export const signOut = form(async () => {
	const { user } = signedIn();
	const { headers } = getRequestEvent().request;
	// Nobody could ever come back to the notes of a guest.
	if (user.isAnonymous) await auth().api.deleteUser({ body: {}, headers });
	else await auth().api.signOut({ headers });
	redirect(303, "/welcome");
});

export const deleteAccount = form(
	v.object({ _password: v.optional(v.string()) }),
	async ({ _password: password }) => {
		signedIn();
		if (!password && (await hasPassword())) invalid("Write your password");
		await attempt((headers) => auth().api.deleteUser({ body: { password }, headers }));
		redirect(303, "/welcome");
	},
);

/** Someone who signs in with GitHub has none. */
export const hasPassword = query(async () => {
	signedIn();
	const { headers } = getRequestEvent().request;
	const accounts = await auth().api.listUserAccounts({ headers });
	return accounts.some(({ providerId }) => providerId === "credential");
});

/** Where this person is signed in. The secret part of each session stays here. */
export const getDevices = query(async () => {
	signedIn();
	const { locals, request } = getRequestEvent();
	const sessions = await auth().api.listSessions({ headers: request.headers });
	return sessions
		.map(({ id, userAgent, updatedAt }) => ({
			id,
			name: deviceName(userAgent ?? ""),
			seen: updatedAt,
			isThis: id === locals.session?.id,
		}))
		.sort((a, b) => Number(b.isThis) - Number(a.isThis) || b.seen.getTime() - a.seen.getTime());
});

/** Signs out one other device, or all of them. */
export const signOutDevice = command(v.nullable(v.string()), async (id) => {
	signedIn();
	const { headers } = getRequestEvent().request;
	if (id === null) await auth().api.revokeOtherSessions({ headers });
	else {
		const sessions = await auth().api.listSessions({ headers });
		const token = sessions.find((session) => session.id === id)?.token;
		if (token) await auth().api.revokeSession({ body: { token }, headers });
	}
	void getDevices().refresh();
});

function deviceName(agent: string): string {
	const system =
		/iPhone|iPad|Android|Windows|Mac OS|CrOS|Linux/.exec(agent)?.[0].replace("Mac OS", "Mac") ?? "";
	const browser = /Edg|OPR|Firefox|Chrome|Safari/.exec(agent)?.[0];
	const names: Record<string, string> = { Edg: "Edge", OPR: "Opera" };
	const program = browser && /Mozilla/.test(agent) ? (names[browser] ?? browser) : "The app";
	return system ? `${program} on ${system}` : program;
}

/** Starts a login with GitHub. The browser goes to the address, and the app opens it over itself. */
export const startGitHub = command(async () => {
	const { url } = await auth().api.signInSocial({
		body: {
			provider: "github",
			callbackURL: "/",
			errorCallbackURL: "/welcome",
			disableRedirect: true,
		},
		headers: getRequestEvent().request.headers,
	});
	return url ?? null;
});
