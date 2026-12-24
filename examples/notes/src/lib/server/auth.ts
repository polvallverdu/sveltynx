import { env } from "cloudflare:workers";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { betterAuth } from "better-auth/minimal";
import { anonymous } from "better-auth/plugins/anonymous";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { BETTER_AUTH_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } from "$app/env/private";
import { getRequestEvent } from "$app/server";
import { connect } from "./db.ts";
import { handOver } from "./hand-over.ts";
import { DAY, DAYS } from "./limits.ts";
import { hash, verify } from "./passwords.ts";
import { removeAll } from "./pictures.ts";
import * as schema from "./schema.ts";

export const hasGitHub = Boolean(GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET);

function create(baseURL: string) {
	const db = connect(env.DB);
	return betterAuth({
		baseURL,
		secret: BETTER_AUTH_SECRET,
		database: drizzleAdapter(db, { provider: "sqlite", schema }),
		advanced: {
			database: { joins: true },
			ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
		},
		// The app has limits of its own, in `hooks.server.ts` and `account.remote.ts`.
		rateLimit: { enabled: false },
		session: {
			expiresIn: (DAYS.session * DAY) / 1000,
			// Asked for whenever somebody changes something that matters, so an old login is enough.
			freshAge: 0,
		},
		// There is no way to send an email yet, so nobody can prove an address or get a new password.
		emailAndPassword: {
			enabled: true,
			minPasswordLength: 10,
			maxPasswordLength: 128,
			password: { hash, verify },
		},
		socialProviders: hasGitHub
			? {
					github: {
						clientId: GITHUB_CLIENT_ID as string,
						clientSecret: GITHUB_CLIENT_SECRET as string,
					},
				}
			: {},
		// An address that nobody proved must not open the account of someone with GitHub, nor the other way.
		account: { accountLinking: { enabled: false } },
		user: {
			deleteUser: {
				enabled: true,
				// The database forgets everything else with the user.
				beforeDelete: (user) => removeAll(db, env.PICTURES, user),
			},
		},
		plugins: [
			anonymous({
				generateName: () => "Guest",
				onLinkAccount: ({ anonymousUser, newUser }) =>
					handOver(db, anonymousUser.user.id, newUser.user.id),
			}),
			sveltekitCookies(getRequestEvent),
		],
	});
}

type Auth = ReturnType<typeof create>;
export type User = Auth["$Infer"]["Session"]["user"];
export type Session = Auth["$Infer"]["Session"]["session"];

const made = new Map<string, Auth>();

/** For the address that the website has now: Cloudflare only lets in those that you gave it. */
export function auth(): Auth {
	const { origin } = getRequestEvent().locals;
	let found = made.get(origin);
	if (!found) {
		found = create(origin);
		made.set(origin, found);
	}
	return found;
}
