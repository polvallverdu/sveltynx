import { NativeError } from "sveltynx/module";
import type { DiscoveryDocument } from "./discovery.js";
import { refuseSecret } from "./platform.js";
import { ask } from "./request.js";

export const GrantType = {
	AuthorizationCode: "authorization_code",
	Implicit: "implicit",
	RefreshToken: "refresh_token",
	ClientCredentials: "client_credentials",
} as const;
export type GrantType = (typeof GrantType)[keyof typeof GrantType];

export const TokenTypeHint = {
	AccessToken: "access_token",
	RefreshToken: "refresh_token",
} as const;
export type TokenTypeHint = (typeof TokenTypeHint)[keyof typeof TokenTypeHint];

export interface TokenRequestConfig {
	clientId: string;
	/** Only on your server. In an app or on a website it throws. */
	clientSecret?: string;
	/** More fields for the request. */
	extraParams?: Record<string, string>;
	extraHeaders?: Record<string, string>;
	scopes?: string[];
}
export interface AccessTokenRequestConfig extends TokenRequestConfig {
	/** What came back from the login. It works once. */
	code: string;
	/** The same one as in the `AuthRequest`. */
	redirectUri: string;
	/** The `codeVerifier` of the `AuthRequest`. Without it the code is of no use to anybody. */
	codeVerifier?: string;
}
export interface RefreshTokenRequestConfig extends TokenRequestConfig {
	refreshToken?: string;
}
export interface RevokeTokenRequestConfig extends Partial<TokenRequestConfig> {
	token: string;
	tokenTypeHint?: TokenTypeHint;
}

export interface TokenResponseConfig {
	accessToken: string;
	tokenType?: string;
	/** For how many seconds the access token works. */
	expiresIn?: number;
	refreshToken?: string;
	scope?: string;
	state?: string;
	idToken?: string;
	/** When it was made, in seconds. */
	issuedAt?: number;
}
export interface ServerTokenResponseConfig {
	access_token: string;
	token_type?: string;
	expires_in?: number | string;
	refresh_token?: string;
	scope?: string;
	state?: string;
	id_token?: string;
	issued_at?: number | string;
}

export const getCurrentTimeInSeconds = (): number => Math.floor(Date.now() / 1000);

const number = (value: number | string | undefined) =>
	value === undefined ? undefined : Number(value);

/** The tokens of a user. Keep them in `@sveltynx/secure-store`, or better only on your server. */
export class TokenResponse implements TokenResponseConfig {
	accessToken: string;
	tokenType: string;
	expiresIn?: number;
	refreshToken?: string;
	scope?: string;
	state?: string;
	idToken?: string;
	issuedAt: number;
	/** What the server answered, with the fields that only it knows. */
	rawResponse?: unknown;

	constructor(response: TokenResponseConfig, rawResponse?: unknown) {
		this.accessToken = response.accessToken;
		this.tokenType = response.tokenType ?? "bearer";
		this.expiresIn = response.expiresIn;
		this.refreshToken = response.refreshToken;
		this.scope = response.scope;
		this.state = response.state;
		this.idToken = response.idToken;
		this.issuedAt = response.issuedAt ?? getCurrentTimeInSeconds();
		this.rawResponse = rawResponse;
	}

	/** Whether the access token works for another 10 minutes, or for `-secondsMargin` seconds. */
	static isTokenFresh(
		token: Pick<TokenResponse, "expiresIn" | "issuedAt">,
		secondsMargin = -600,
	): boolean {
		if (!token) return false;
		if (!token.expiresIn) return true;
		return getCurrentTimeInSeconds() < token.issuedAt + token.expiresIn + secondsMargin;
	}

	static fromQueryParams(params: Record<string, string>): TokenResponse {
		return fromServer(params as unknown as ServerTokenResponseConfig);
	}

	getRequestConfig(): TokenResponseConfig {
		const { rawResponse: _, ...config } = { ...this };
		return config;
	}

	/** Gets a new access token, and keeps it here. */
	async refreshAsync(
		config: Omit<RefreshTokenRequestConfig, "refreshToken">,
		discovery: Pick<DiscoveryDocument, "tokenEndpoint">,
	): Promise<TokenResponse> {
		const { refreshToken } = this;
		const fresh = await refreshAsync({ ...config, refreshToken }, discovery);
		for (const [key, value] of Object.entries(fresh.getRequestConfig())) {
			// Most servers leave out what stays the same, such as the refresh token.
			if (value !== undefined) Object.assign(this, { [key]: value });
		}
		this.expiresIn = fresh.expiresIn;
		return this;
	}

	shouldRefresh(): boolean {
		return !TokenResponse.isTokenFresh(this) && Boolean(this.refreshToken);
	}
}

const fromServer = (answer: ServerTokenResponseConfig, raw?: unknown) =>
	new TokenResponse(
		{
			accessToken: answer.access_token,
			tokenType: answer.token_type,
			expiresIn: number(answer.expires_in),
			refreshToken: answer.refresh_token,
			scope: answer.scope,
			state: answer.state,
			idToken: answer.id_token,
			issuedAt: number(answer.issued_at),
		},
		raw,
	);

function needs(value: unknown, what: string): asserts value {
	if (!value) throw new NativeError("ERR_INVALID_ARGUMENT", what);
}

/** A form for the login server, with who asks. */
abstract class Request<Config extends Partial<TokenRequestConfig>> {
	constructor(protected readonly request: Config) {
		refuseSecret(request.clientSecret);
	}

	getRequestConfig(): Config {
		return this.request;
	}

	getHeaders(): Record<string, string> {
		const { clientId, clientSecret, extraHeaders } = this.request;
		const headers: Record<string, string> = {};
		for (const [name, value] of Object.entries(extraHeaders ?? {})) {
			headers[name.toLowerCase()] = value;
		}
		headers["content-type"] = "application/x-www-form-urlencoded";
		if (clientSecret !== undefined) {
			// https://www.rfc-editor.org/rfc/rfc6749#section-2.3.1
			const who = [clientId ?? "", clientSecret].map(encodeURIComponent).join(":");
			headers.authorization = `Basic ${btoa(who)}`;
		}
		return headers;
	}

	protected send<Answer>(url: string): Promise<Answer> {
		const body = new URLSearchParams(this.getQueryBody()).toString();
		return ask<Answer>(url, { method: "POST", headers: this.getHeaders(), body });
	}

	abstract getQueryBody(): Record<string, string>;
}

/** Asks for tokens. */
export abstract class TokenRequest<Config extends TokenRequestConfig> extends Request<Config> {
	constructor(
		request: Config,
		readonly grantType: GrantType,
	) {
		super(request);
	}

	async performAsync(discovery: Pick<DiscoveryDocument, "tokenEndpoint">): Promise<TokenResponse> {
		needs(discovery.tokenEndpoint, "The discovery document has no tokenEndpoint");
		const answer = await this.send<ServerTokenResponseConfig>(discovery.tokenEndpoint);
		needs(answer?.access_token, "The login server answered without an access token");
		return fromServer(answer, answer);
	}

	getQueryBody(): Record<string, string> {
		const { clientId, clientSecret, scopes, extraParams } = this.request;
		return {
			...extraParams,
			grant_type: this.grantType,
			// With a secret it is in the header.
			...(clientSecret === undefined && { client_id: clientId }),
			...(scopes && { scope: scopes.join(" ") }),
		};
	}
}

/** Makes tokens of the code that a login gave. */
export class AccessTokenRequest extends TokenRequest<AccessTokenRequestConfig> {
	constructor(request: AccessTokenRequestConfig) {
		needs(request.code, "AccessTokenRequest needs the code that the login gave");
		needs(request.redirectUri, "AccessTokenRequest needs the redirectUri of the AuthRequest");
		super(request, GrantType.AuthorizationCode);
	}

	override getQueryBody(): Record<string, string> {
		const { code, redirectUri, codeVerifier } = this.request;
		return {
			...super.getQueryBody(),
			code,
			redirect_uri: redirectUri,
			...(codeVerifier && { code_verifier: codeVerifier }),
		};
	}
}

export class RefreshTokenRequest extends TokenRequest<RefreshTokenRequestConfig> {
	constructor(request: RefreshTokenRequestConfig) {
		needs(request.refreshToken, "RefreshTokenRequest needs a refreshToken");
		super(request, GrantType.RefreshToken);
	}

	override getQueryBody(): Record<string, string> {
		return { ...super.getQueryBody(), refresh_token: String(this.request.refreshToken) };
	}
}

export class RevokeTokenRequest extends Request<RevokeTokenRequestConfig> {
	constructor(request: RevokeTokenRequestConfig) {
		needs(request.token, "RevokeTokenRequest needs a token");
		super(request);
	}

	async performAsync(discovery: Pick<DiscoveryDocument, "revocationEndpoint">): Promise<boolean> {
		needs(discovery.revocationEndpoint, "The discovery document has no revocationEndpoint");
		await this.send(discovery.revocationEndpoint);
		return true;
	}

	getQueryBody(): Record<string, string> {
		const { token, tokenTypeHint, clientId, clientSecret, extraParams } = this.request;
		return {
			...extraParams,
			token,
			...(tokenTypeHint && { token_type_hint: tokenTypeHint }),
			...(clientId && clientSecret === undefined && { client_id: clientId }),
		};
	}
}

/** Makes tokens of the code that a login gave. Do it on your server if you can. */
export const exchangeCodeAsync = async (
	config: AccessTokenRequestConfig,
	discovery: Pick<DiscoveryDocument, "tokenEndpoint">,
): Promise<TokenResponse> => new AccessTokenRequest(config).performAsync(discovery);

/** Gets a new access token, when the old one is over. */
export const refreshAsync = async (
	config: RefreshTokenRequestConfig,
	discovery: Pick<DiscoveryDocument, "tokenEndpoint">,
): Promise<TokenResponse> => new RefreshTokenRequest(config).performAsync(discovery);

/** Ends a token, so that nobody can use it any more. */
export const revokeAsync = async (
	config: RevokeTokenRequestConfig,
	discovery: Pick<DiscoveryDocument, "revocationEndpoint">,
): Promise<boolean> => new RevokeTokenRequest(config).performAsync(discovery);

/** Asks the login server who the user is. */
export async function fetchUserInfoAsync(
	{ accessToken }: Pick<TokenResponse, "accessToken">,
	{ userInfoEndpoint }: Pick<DiscoveryDocument, "userInfoEndpoint">,
): Promise<Record<string, unknown>> {
	needs(userInfoEndpoint, "The discovery document has no userInfoEndpoint");
	return ask(userInfoEndpoint, {
		method: "GET",
		headers: { authorization: `Bearer ${accessToken}` },
	});
}
