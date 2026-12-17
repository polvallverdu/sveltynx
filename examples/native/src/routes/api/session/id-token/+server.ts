import { randomBytes } from "node:crypto";
import { error, json } from "@sveltejs/kit";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ISSUER } from "#lib/login.ts";
import { startSession } from "#lib/server/session.ts";
import type { RequestHandler } from "./$types";

/** For Google it is https://www.googleapis.com/oauth2/v3/certs */
const keys = createRemoteJWKSet(new URL(`${ISSUER}/keys`));

/** Makes a nonce. It comes back inside the token, so nobody can use a token that they found. */
export const GET: RequestHandler = ({ cookies }) => {
	const nonce = randomBytes(16).toString("base64url");
	cookies.set("nonce", nonce, { path: "/api/session", maxAge: 600 });
	return json({ nonce });
};

/** Finishes a login that gave the app an ID token, such as the one of Google on Android. */
export const POST: RequestHandler = async ({ request, cookies }) => {
	const { idToken } = await request.json();
	const nonce = cookies.get("nonce");
	cookies.delete("nonce", { path: "/api/session" });
	// For Google the issuer is https://accounts.google.com, and the audience your Web client.
	const token = await jwtVerify(String(idToken), keys, {
		issuer: ISSUER,
		audience: "example-app",
	}).catch(() => error(401, "The token is not from the login server, or not for this app"));
	const { payload } = token;
	if (!nonce || payload.nonce !== nonce) error(401, "The token is not for this login");
	startSession(cookies, { name: String(payload.name), email: String(payload.email) });
	return json({ name: payload.name });
};
