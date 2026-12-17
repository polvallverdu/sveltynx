import { error, json } from "@sveltejs/kit";
import * as AuthSession from "@sveltynx/auth-session";
import { ISSUER } from "#lib/login.ts";
import { startSession } from "#lib/server/session.ts";
import type { RequestHandler } from "./$types";

/** Finishes a login: it makes tokens of the app's code, with the secret that only this server knows. */
export const POST: RequestHandler = async ({ request, cookies }) => {
	const { code, codeVerifier, redirectUri } = await request.json();
	const discovery = await AuthSession.fetchDiscoveryAsync(ISSUER);
	let user: Record<string, unknown>;
	try {
		const tokens = await AuthSession.exchangeCodeAsync(
			{
				clientId: "example-server",
				// Yours is in an environment variable.
				clientSecret: "only-the-server-knows",
				code,
				codeVerifier,
				redirectUri,
			},
			discovery,
		);
		user = await AuthSession.fetchUserInfoAsync(tokens, discovery);
	} catch (reason) {
		if (reason instanceof AuthSession.ResponseError) error(401, reason.message);
		throw reason;
	}
	startSession(cookies, { name: String(user.name), email: String(user.email) });
	return json({ name: user.name });
};
