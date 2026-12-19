const { createHash, randomBytes } = require("node:crypto");

const AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const CLIENT_SUFFIX = ".apps.googleusercontent.com";
const STORED = "google-sign-in";

const fail = (code, message) => Object.assign(new Error(message), { nativeCode: code });
const base64url = (bytes) => Buffer.from(bytes).toString("base64url");

function claimsOf(idToken) {
	try {
		return JSON.parse(Buffer.from(String(idToken).split(".")[1], "base64url").toString("utf8"));
	} catch {
		throw fail("ERR_GOOGLE_SIGN_IN", "Google answered with an ID token that could not be read");
	}
}

/** Nobody checks the token here. That is for the server, as on Android. */
function userOf(idToken) {
	const claims = claimsOf(idToken);
	if (typeof claims.sub !== "string") {
		throw fail("ERR_GOOGLE_SIGN_IN", "Google answered with an ID token without a user");
	}
	return {
		idToken,
		user: {
			id: claims.sub,
			email: claims.email ?? "",
			name: claims.name ?? null,
			givenName: claims.given_name ?? null,
			familyName: claims.family_name ?? null,
			photo: claims.picture ?? null,
		},
	};
}

/**
 * The redirect of a Google client ID of type iOS, which Google also gives to Mac apps: the reversed
 * client ID as a custom scheme. Such clients need no secret, unlike those of type "Desktop".
 */
function redirectOf(clientId) {
	if (typeof clientId !== "string" || !clientId.endsWith(CLIENT_SUFFIX)) {
		throw fail(
			"DEVELOPER_ERROR",
			'Call GoogleSignin.configure({ webClientId, desktopClientId }) on desktop. "desktopClientId" is the ' +
				'client ID of type "iOS" in the Google project of webClientId, ending in .apps.googleusercontent.com',
		);
	}
	const scheme = `com.googleusercontent.apps.${clientId.slice(0, -CLIENT_SUFFIX.length)}`;
	return { scheme, redirect: `${scheme}:/oauth2redirect` };
}

/**
 * Sign in with Google through the system's sign-in sheet (ASWebAuthenticationSession), with OAuth 2
 * and PKCE, as Google's own SDK does on macOS. The token's audience is the web client, so the server
 * checks it as it does Android's. The refresh token stays in the Keychain for `signInSilently`.
 */
function createGoogleSignIn({ openAuthSession, store, fetch = globalThis.fetch }) {
	let busy = false;

	async function token(fields) {
		let response;
		try {
			response = await fetch(TOKEN, {
				method: "POST",
				headers: {
					"content-type": "application/x-www-form-urlencoded",
					accept: "application/json",
				},
				body: new URLSearchParams(fields).toString(),
			});
		} catch (error) {
			throw fail("ERR_GOOGLE_SIGN_IN", `Could not reach Google: ${error.message ?? error}`);
		}
		const answer = await response.json().catch(() => ({}));
		if (response.ok && typeof answer.id_token === "string") return answer;
		const reason = answer.error_description ?? answer.error ?? `status ${response.status}`;
		const error = fail(
			answer.error === "invalid_client" || answer.error === "unauthorized_client"
				? "DEVELOPER_ERROR"
				: "ERR_GOOGLE_SIGN_IN",
			`Google did not give a token: ${reason}`,
		);
		error.oauthError = answer.error;
		throw error;
	}

	async function remember(options, refreshToken) {
		if (!store || !refreshToken) return;
		const saved = JSON.stringify({
			refreshToken,
			webClientId: options.webClientId,
			desktopClientId: options.desktopClientId,
		});
		await store.set(STORED, saved).catch((error) => {
			console.error("Could not keep the Google sign-in in the Keychain", error);
		});
	}

	async function signIn(options = {}) {
		const { redirect } = redirectOf(options.desktopClientId);
		if (busy) throw fail("IN_PROGRESS", "A Google sign-in is already open");
		busy = true;
		try {
			const verifier = base64url(randomBytes(32));
			const state = base64url(randomBytes(16));
			const url = new URL(AUTHORIZE);
			url.search = new URLSearchParams({
				client_id: options.desktopClientId,
				redirect_uri: redirect,
				response_type: "code",
				scope: "openid email profile",
				code_challenge: base64url(createHash("sha256").update(verifier).digest()),
				code_challenge_method: "S256",
				state,
				prompt: "select_account",
				...(options.nonce && { nonce: options.nonce }),
				...(options.hostedDomain && { hd: options.hostedDomain }),
			}).toString();
			const result = await openAuthSession(url.toString(), redirect, {});
			if (result?.type === "locked") throw fail("IN_PROGRESS", "Another sign-in sheet is open");
			if (result?.type !== "success") return { type: "cancelled" };
			const answer = new URL(result.url).searchParams;
			if (answer.get("state") !== state) {
				throw fail("ERR_GOOGLE_SIGN_IN", "Google's answer was for another sign-in");
			}
			const error = answer.get("error");
			if (error === "access_denied") return { type: "cancelled" };
			if (error) throw fail("ERR_GOOGLE_SIGN_IN", `Google did not sign in: ${error}`);
			const code = answer.get("code");
			if (!code) throw fail("ERR_GOOGLE_SIGN_IN", "Google answered without a code");
			const tokens = await token({
				grant_type: "authorization_code",
				code,
				client_id: options.desktopClientId,
				redirect_uri: redirect,
				code_verifier: verifier,
				audience: options.webClientId,
			});
			const data = userOf(tokens.id_token);
			if (options.nonce && claimsOf(tokens.id_token).nonce !== options.nonce) {
				throw fail("ERR_GOOGLE_SIGN_IN", "Google's token does not carry the nonce");
			}
			await remember(options, tokens.refresh_token);
			return { type: "success", data };
		} finally {
			busy = false;
		}
	}

	async function signInSilently(options = {}) {
		redirectOf(options.desktopClientId);
		const none = { type: "noSavedCredentialFound" };
		// A refreshed token carries no nonce, and anything else would show the sign-in sheet.
		if (options.nonce || !store) return none;
		let saved;
		try {
			saved = JSON.parse((await store.get(STORED)) ?? "null");
		} catch {
			saved = null;
		}
		if (
			!saved?.refreshToken ||
			saved.webClientId !== options.webClientId ||
			saved.desktopClientId !== options.desktopClientId
		) {
			return none;
		}
		try {
			const tokens = await token({
				grant_type: "refresh_token",
				refresh_token: saved.refreshToken,
				client_id: options.desktopClientId,
				audience: options.webClientId,
			});
			if (tokens.refresh_token) await remember(options, tokens.refresh_token);
			return { type: "success", data: userOf(tokens.id_token) };
		} catch (error) {
			if (error.oauthError !== "invalid_grant") throw error;
			// The user took the app's access back, or the token expired.
			await store.delete(STORED).catch(() => {});
			return none;
		}
	}

	return {
		methods: new Map([
			["hasPlayServices", () => true],
			["signIn", signIn],
			["signInSilently", signInSilently],
			["signOut", async () => (store ? (await store.delete(STORED), null) : null)],
		]),
		close() {},
	};
}

module.exports = { createGoogleSignIn, redirectOf };
