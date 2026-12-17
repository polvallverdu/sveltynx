import { afterAll, expect, test } from "bun:test";
import { challenge } from "../src/auth-request.js";
import * as auth from "../src/index.js";

const asked: { path: string; headers: Headers; form: Record<string, string> }[] = [];
const server = Bun.serve({
	port: 0,
	async fetch(request) {
		const { pathname: path, origin } = new URL(request.url);
		const form = Object.fromEntries(new URLSearchParams(await request.text()));
		asked.push({ path, headers: request.headers, form });
		if (path === "/.well-known/openid-configuration") {
			return Response.json({
				issuer: origin,
				authorization_endpoint: `${origin}/authorize?kind=app`,
				token_endpoint: `${origin}/token`,
				revocation_endpoint: `${origin}/revoke`,
				userinfo_endpoint: `${origin}/user`,
			});
		}
		if (path === "/user") return Response.json({ sub: request.headers.get("authorization") });
		if (path === "/revoke") return new Response(null);
		if (path === "/broken") return new Response("<h1>Oh no</h1>", { status: 502 });
		if (form.code === "used") {
			return Response.json(
				{ error: "invalid_grant", error_description: "The code was used" },
				{ status: 400 },
			);
		}
		if (form.grant_type === "refresh_token") {
			return Response.json({ access_token: "second", token_type: "Bearer", expires_in: 60 });
		}
		return Response.json({ access_token: "first", refresh_token: "again", expires_in: "3600" });
	},
});
const issuer = server.url.origin;
afterAll(() => server.stop(true));
const last = () => asked.at(-1) as (typeof asked)[number];

const config = { clientId: "cafe", redirectUri: "cafe://auth", scopes: ["openid", "email"] };

test("makes the code challenge of RFC 7636", async () => {
	expect(await challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
		"E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
	);
});

test("makes the address of the login page", async () => {
	const request = await auth.loadAsync(
		{ ...config, prompt: ["login", "consent"], extraParams: { nonce: "n", state: "mine" } },
		issuer,
	);
	const url = new URL(String(request.url));
	expect(Object.fromEntries(url.searchParams)).toEqual({
		kind: "app",
		nonce: "n",
		client_id: "cafe",
		redirect_uri: "cafe://auth",
		response_type: "code",
		scope: "openid email",
		prompt: "login consent",
		state: request.state,
		code_challenge: await challenge(String(request.codeVerifier)),
		code_challenge_method: "S256",
	});
	expect(request.codeVerifier).toMatch(/^[\w-]{43}$/);
	const other = new auth.AuthRequest(config);
	expect(other.state).not.toBe(request.state);
	expect(other.state).toMatch(/^[\w-]{22}$/);
});

test("refuses what would not be safe", () => {
	const make = (more: object) => () => new auth.AuthRequest({ ...config, ...more });
	expect(make({ clientSecret: "x" })).toThrow("secret");
	expect(make({ extraParams: { client_secret: "x" } })).toThrow("secret");
	expect(make({ codeChallengeMethod: "plain" })).toThrow("Plain");
});

test("checks what comes back", async () => {
	const request = await auth.loadAsync(config, issuer);
	const read = (query: string) =>
		request.parseReturnUrl(`cafe://auth${query}`) as Extract<
			auth.AuthSessionResult,
			{ url: string }
		>;
	const { state } = request;
	expect(read(`?code=1%2F2&state=${state}`)).toMatchObject({
		type: "success",
		params: { code: "1/2" },
		error: null,
		authentication: null,
	});
	expect(read(`?code=1&state=${state}&iss=${encodeURIComponent(issuer)}`).type).toBe("success");
	expect(read(`?code=1&state=${state}&iss=https://evil.example`).errorCode).toBe("issuer_mismatch");
	expect(read("?code=1&state=other").errorCode).toBe("state_mismatch");
	expect(read("?code=1").errorCode).toBe("state_mismatch");
	expect(read(`#access_token=stolen&state=other`).authentication).toBeNull();
	expect(read(`#access_token=t&expires_in=60&state=${state}`).authentication).toMatchObject({
		accessToken: "t",
		expiresIn: 60,
	});
	const denied = read(`?error=access_denied&state=${state}`);
	expect(denied.type).toBe("error");
	expect(denied.error).toBeInstanceOf(auth.AuthError);
	expect(denied.errorCode).toBe("access_denied");
});

test("exchanges, refreshes and revokes", async () => {
	const discovery = await auth.fetchDiscoveryAsync(`${issuer}/`);
	const token = await auth.exchangeCodeAsync(
		{ clientId: "cafe", redirectUri: "cafe://auth", code: "c", codeVerifier: "v" },
		discovery,
	);
	expect(last().form).toEqual({
		grant_type: "authorization_code",
		client_id: "cafe",
		code: "c",
		redirect_uri: "cafe://auth",
		code_verifier: "v",
	});
	expect(token).toMatchObject({ accessToken: "first", refreshToken: "again", expiresIn: 3600 });
	expect(token.shouldRefresh()).toBe(false);
	token.issuedAt -= 3600;
	expect(token.shouldRefresh()).toBe(true);

	await token.refreshAsync({ clientId: "cafe" }, discovery);
	expect(last().form).toEqual({
		grant_type: "refresh_token",
		client_id: "cafe",
		refresh_token: "again",
	});
	expect(token).toMatchObject({ accessToken: "second", refreshToken: "again", expiresIn: 60 });

	expect(await auth.fetchUserInfoAsync(token, discovery)).toEqual({ sub: "Bearer second" });
	expect(
		await auth.revokeAsync({ token: "again", tokenTypeHint: "refresh_token" }, discovery),
	).toBe(true);
	expect(last().form).toEqual({ token: "again", token_type_hint: "refresh_token" });
});

test("says what the login server did not like", async () => {
	const exchange = (code: string, path: string) =>
		auth.exchangeCodeAsync({ ...config, code }, { tokenEndpoint: issuer + path });
	const error = await exchange("used", "/token").catch((thrown) => thrown);
	expect(error).toBeInstanceOf(auth.TokenError);
	expect(error.code).toBe("invalid_grant");
	expect(exchange("secret-code", "/broken")).rejects.toThrow("502");
});

test("sends a secret from the server, and from nowhere else", async () => {
	const exchange = () =>
		auth.exchangeCodeAsync(
			{ ...config, code: "c", clientSecret: "a b" },
			{ tokenEndpoint: `${issuer}/token` },
		);
	await exchange();
	expect(last().headers.get("authorization")).toBe(`Basic ${btoa("cafe:a%20b")}`);
	expect(last().form.client_id).toBeUndefined();
	Object.assign(globalThis, { window: {}, location: new URL("http://192.168.1.2:5173/x") });
	try {
		expect(exchange()).rejects.toThrow("must stay on your server");
		expect(auth.makeRedirectUri({ path: "/auth" })).toBe("http://192.168.1.2:5173/auth");
		expect(
			auth.makeRedirectUri({ path: "auth", preferLocalhost: true, queryParams: { a: "1 2" } }),
		).toBe("http://localhost:5173/auth?a=1+2");
	} finally {
		Reflect.deleteProperty(globalThis, "window");
	}
	expect(auth.makeRedirectUri()).toBe("");
});
