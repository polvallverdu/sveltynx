/**
 * A small login server with OAuth and OpenID Connect, for the pages /sign-in and /auth-session:
 * `bun oauth-server.ts`. The phone reaches it with `adb reverse tcp:3200 tcp:3200`. It has one user and no
 * password, so it is for trying things out and for nothing else.
 */
const PORT = 3200;
const ISSUER = `http://localhost:${PORT}`;

/** An app can keep no secret, so its client has none. The other one is for the app's own server. */
const CLIENTS: Record<string, { secret?: string; redirects: RegExp }> = {
	"example-app": { redirects: /^sveltynx-modules:\/\/|^http:\/\/localhost:\d+\// },
	"example-server": {
		secret: "only-the-server-knows",
		redirects: /^sveltynx-modules:\/\/|^http:\/\/localhost:\d+\//,
	},
};
const ANA = { sub: "ana-1", name: "Ana", email: "ana@cafe.example", email_verified: true };

interface Login {
	client: string;
	redirect: string;
	challenge: string;
	scope: string;
	nonce?: string;
}
const codes = new Map<string, Login>();
const refreshTokens = new Map<string, Login>();
const accessTokens = new Set<string>();

const base64url = (bytes: ArrayBuffer | Uint8Array | string) =>
	Buffer.from(bytes as Uint8Array).toString("base64url");
const random = () => base64url(crypto.getRandomValues(new Uint8Array(24)));
const keys = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
	"sign",
	"verify",
]);
const jwk = {
	...(await crypto.subtle.exportKey("jwk", keys.publicKey)),
	kid: "1",
	alg: "ES256",
	use: "sig",
};

async function idToken({ client, nonce }: Login): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const claims = { iss: ISSUER, aud: client, iat: now, exp: now + 600, ...ANA, nonce };
	const text = [{ alg: "ES256", kid: "1" }, claims]
		.map((part) => base64url(JSON.stringify(part)))
		.join(".");
	const algorithm = { name: "ECDSA", hash: "SHA-256" };
	const signature = await crypto.subtle.sign(algorithm, keys.privateKey, Buffer.from(text));
	return `${text}.${base64url(signature)}`;
}

async function tokens(login: Login) {
	const [access_token, refresh_token] = [random(), random()];
	accessTokens.add(access_token);
	refreshTokens.set(refresh_token, login);
	const { scope } = login;
	return Response.json({
		access_token,
		refresh_token,
		token_type: "Bearer",
		expires_in: 3600,
		scope,
		...(scope.split(" ").includes("openid") && { id_token: await idToken(login) }),
	});
}

const wrong = (error: string, error_description: string, status = 400) =>
	Response.json({ error, error_description }, { status });

/** One whose headers can still change, unlike that of `Response.redirect`. */
const sendTo = (location: string) => new Response(null, { status: 302, headers: { location } });

const page = (body: string, status = 200) =>
	new Response(
		`<!doctype html><meta name="viewport" content="width=device-width"><title>Example login</title>
<style>body{font:18px system-ui;margin:3rem 1.5rem}a{display:block;margin:1rem 0;padding:1rem;border-radius:.5rem;background:#1d4ed8;color:#fff;text-align:center;text-decoration:none}a.no{background:#6b7280}</style>
${body}`,
		{
			status,
			headers: {
				"content-type": "text/html",
				// As Google does. It cuts the tie between the window and the website that opened it.
				"cross-origin-opener-policy": "same-origin",
			},
		},
	);

function authorize(url: URL): Response {
	const asked = Object.fromEntries(url.searchParams);
	const client = CLIENTS[asked.client_id ?? ""];
	const redirect = asked.redirect_uri ?? "";
	// Nobody gets sent to an address that the client does not own.
	if (!client?.redirects.test(redirect)) return page("<h1>Unknown app or address</h1>", 400);
	const back = (params: Record<string, string>) => {
		const address = new URL(redirect);
		const all = { ...params, state: asked.state ?? "", iss: ISSUER };
		for (const [name, value] of Object.entries(all)) address.searchParams.set(name, value);
		return address.href;
	};
	if (asked.response_type !== "code" || !asked.state) {
		return sendTo(back({ error: "invalid_request" }));
	}
	if (asked.code_challenge_method !== "S256" || !asked.code_challenge) {
		return sendTo(
			back({ error: "invalid_request", error_description: "This server wants PKCE with S256" }),
		);
	}
	const yes = () => {
		const code = random();
		codes.set(code, {
			client: String(asked.client_id),
			redirect,
			challenge: String(asked.code_challenge),
			scope: asked.scope ?? "",
			nonce: asked.nonce,
		});
		setTimeout(() => codes.delete(code), 60_000);
		return back({ code });
	};
	const no = back({ error: "access_denied", error_description: "The user said no" });
	// The checks have no finger to tap with.
	if (asked.login_hint === "ana") return sendTo(yes());
	if (asked.login_hint === "nobody") return sendTo(no);
	const html = (text: string) => text.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
	return page(
		`<h1>Example login</h1><p>${Object.keys(CLIENTS).find((id) => id === asked.client_id)} wants to know who you are.</p>
<a href="${html(yes())}">Sign in as Ana</a><a class="no" href="${html(no)}">No</a>`,
	);
}

/** Who asks for a token. Null if that is not true. */
function clientOf(request: Request, form: URLSearchParams): string | null {
	const [kind, value = ""] = (request.headers.get("authorization") ?? "").split(" ");
	const basic = kind === "Basic" ? atob(value).split(":").map(decodeURIComponent) : undefined;
	const id = basic?.[0] ?? form.get("client_id") ?? "";
	const client = CLIENTS[id];
	return client && client.secret === basic?.[1] ? id : null;
}

async function token(request: Request): Promise<Response> {
	const form = new URLSearchParams(await request.text());
	const client = clientOf(request, form);
	if (!client) return wrong("invalid_client", "The client or its secret is wrong", 401);
	if (form.get("grant_type") === "refresh_token") {
		const old = form.get("refresh_token") ?? "";
		const login = refreshTokens.get(old);
		refreshTokens.delete(old);
		if (login?.client !== client) return wrong("invalid_grant", "The refresh token is over");
		return tokens(login);
	}
	const code = form.get("code") ?? "";
	const login = codes.get(code);
	codes.delete(code);
	const verifier = form.get("code_verifier") ?? "";
	const hash = base64url(await crypto.subtle.digest("SHA-256", Buffer.from(verifier)));
	if (login?.client !== client || login.redirect !== form.get("redirect_uri")) {
		return wrong("invalid_grant", "The code is not for this client or address, or was used");
	}
	if (hash !== login.challenge) return wrong("invalid_grant", "The code_verifier is wrong");
	return tokens(login);
}

/** Lets a website on another address ask for tokens. An app needs no such thing. */
function allowWebsites(response: Response): Response {
	response.headers.set("access-control-allow-origin", "*");
	response.headers.set("access-control-allow-headers", "authorization, content-type");
	return response;
}

async function answer(request: Request): Promise<Response> {
	if (request.method === "OPTIONS") return new Response();
	const url = new URL(request.url);
	console.log(request.method, url.pathname);
	switch (url.pathname) {
		case "/.well-known/openid-configuration":
			return Response.json({
				issuer: ISSUER,
				authorization_endpoint: `${ISSUER}/authorize`,
				token_endpoint: `${ISSUER}/token`,
				revocation_endpoint: `${ISSUER}/revoke`,
				userinfo_endpoint: `${ISSUER}/userinfo`,
				jwks_uri: `${ISSUER}/keys`,
				authorization_response_iss_parameter_supported: true,
				code_challenge_methods_supported: ["S256"],
				id_token_signing_alg_values_supported: ["ES256"],
			});
		case "/keys":
			return Response.json({ keys: [jwk] });
		case "/authorize":
			return authorize(url);
		case "/token":
			return token(request);
		case "/revoke": {
			const form = new URLSearchParams(await request.text());
			refreshTokens.delete(form.get("token") ?? "");
			accessTokens.delete(form.get("token") ?? "");
			return new Response();
		}
		case "/userinfo": {
			const [, access = ""] = (request.headers.get("authorization") ?? "").split(" ");
			return accessTokens.has(access)
				? Response.json(ANA)
				: wrong("invalid_token", "The access token is over", 401);
		}
	}
	return page(
		"<h1>A page for openBrowserAsync</h1><a href='sveltynx-modules://network'>Open the app</a>",
	);
}

Bun.serve({
	port: PORT,
	fetch: async (request) => allowWebsites(await answer(request)),
});
console.log(`Listening on ${ISSUER}`);
