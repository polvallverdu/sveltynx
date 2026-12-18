import {
	type AuthSessionOpenOptions,
	getPendingAuthSessionResultAsync,
	openAuthSessionAsync,
	type WebBrowserAuthSessionResult,
} from "@sveltynx/web-browser";
import { NativeError, nativeModule } from "sveltynx/module";
import type { DiscoveryDocument } from "./discovery.js";
import { AuthError } from "./errors.js";
import { isDesktop, isPhone } from "./platform.js";
import { TokenResponse } from "./tokens.js";

export const CodeChallengeMethod = {
	S256: "S256",
	/** Not safe, so `AuthRequest` refuses it. */
	Plain: "plain",
} as const;
export type CodeChallengeMethod = (typeof CodeChallengeMethod)[keyof typeof CodeChallengeMethod];

export const ResponseType = {
	/** What you want: a code that is worth nothing without the `codeVerifier`. */
	Code: "code",
	/** Tokens in the address itself. Only for servers that cannot do better. */
	Token: "token",
	IdToken: "id_token",
} as const;
export type ResponseType = (typeof ResponseType)[keyof typeof ResponseType];

/** What the login page asks, even if it knows the user already. */
export const Prompt = {
	None: "none",
	Login: "login",
	Consent: "consent",
	SelectAccount: "select_account",
} as const;
export type Prompt = (typeof Prompt)[keyof typeof Prompt];

export interface AuthRequestConfig {
	/** Who your app is at the login server. It is no secret. */
	clientId: string;
	/** Where the browser comes back to. Make it with `makeRedirectUri`, and tell it to the login server. */
	redirectUri: string;
	/** `code` without it. */
	responseType?: ResponseType | (string & {});
	/** What you want to know or do, such as `["openid", "email"]`. */
	scopes?: string[];
	prompt?: Prompt | Prompt[];
	/** Comes back with the answer, which shows that it is for this request. It is random without it. */
	state?: string;
	/** Only `S256`. */
	codeChallengeMethod?: CodeChallengeMethod;
	/** More fields for the login page, such as `nonce`. */
	extraParams?: Record<string, string>;
}
export type AuthDiscoveryDocument = Pick<
	DiscoveryDocument,
	"authorizationEndpoint" | "discoveryDocument"
>;
export interface AuthRequestPromptOptions extends AuthSessionOpenOptions {
	/** Another address to start at. */
	url?: string;
}

export type AuthSessionResult =
	/** The user or the app closed the login, or another one is open. */
	| { type: "cancel" | "dismiss" | "opened" | "locked" }
	| {
			type: "error" | "success";
			error: AuthError | null;
			/** What came back, such as `code`. */
			params: Record<string, string>;
			/** The tokens, if you asked for them in place of a code. */
			authentication: TokenResponse | null;
			url: string;
			errorCode: string | null;
	  };

const STORED = "sveltynx:auth-request";

/** What an app has to know to finish a login after Android closed it. */
interface Stored {
	config: AuthRequestConfig;
	codeVerifier: string;
	url: string;
	issuer?: string;
}

const toUrl = (bytes: Uint8Array) =>
	btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");
const random = (size: number) => toUrl(crypto.getRandomValues(new Uint8Array(size)));
const randomAsync = async (size: number) =>
	isDesktop
		? toUrl(await nativeModule("WebCrypto").callAsync<Uint8Array>("random", size))
		: random(size);

/** The `code_challenge` of a `code_verifier`: https://www.rfc-editor.org/rfc/rfc7636#section-4.2 */
export const challenge = async (verifier: string): Promise<string> =>
	toUrl(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));

/**
 * One login with OAuth or OpenID Connect. It always has a `state` and a PKCE code, and it checks what comes
 * back.
 */
export class AuthRequest implements AuthRequestConfig {
	readonly clientId: string;
	readonly redirectUri: string;
	readonly responseType: string;
	readonly scopes?: string[];
	readonly prompt?: Prompt | Prompt[];
	readonly extraParams: Record<string, string>;
	readonly codeChallengeMethod = CodeChallengeMethod.S256;
	/** Where the login starts, once `makeAuthUrlAsync` or `loadAsync` made it. */
	url: string | null = null;
	/** Your server needs it to exchange the code. Give it to nobody else. */
	codeVerifier?: string;
	codeChallenge?: string;
	private issuer?: string;
	private requestState?: string;
	private preparing?: Promise<string>;

	/** On desktop this is ready after preparation, or immediately when supplied in the config. */
	get state(): string {
		if (this.requestState === undefined) {
			throw new NativeError(
				"ERR_AUTH_REQUEST_NOT_READY",
				"Prepare the sign-in request before reading its state",
			);
		}
		return this.requestState;
	}

	constructor(config: AuthRequestConfig) {
		const wrong = (message: string) => new NativeError("ERR_INVALID_ARGUMENT", message);
		if (config.codeChallengeMethod === CodeChallengeMethod.Plain) {
			throw wrong("AuthRequest does not do CodeChallengeMethod.Plain, as it protects nothing");
		}
		if ("clientSecret" in config || config.extraParams?.client_secret) {
			throw wrong(
				"AuthRequest takes no client secret, as everybody can read the address of a login. Only your server may have it",
			);
		}
		this.clientId = config.clientId;
		this.redirectUri = config.redirectUri;
		this.responseType = config.responseType ?? ResponseType.Code;
		this.scopes = config.scopes;
		this.prompt = config.prompt;
		this.extraParams = config.extraParams ?? {};
		this.requestState = config.state || (isDesktop ? undefined : random(16));
	}

	private prepare(): Promise<string> {
		this.preparing ??= (async () => {
			this.requestState ??= await randomAsync(16);
			this.codeVerifier ??= isDesktop ? await randomAsync(32) : random(32);
			const codeChallenge = await challenge(this.codeVerifier);
			this.codeChallenge = codeChallenge;
			return codeChallenge;
		})().finally(() => {
			this.preparing = undefined;
		});
		return this.preparing;
	}

	async getAuthRequestConfigAsync(): Promise<AuthRequestConfig & { codeChallenge: string }> {
		const codeChallenge = await this.prepare();
		return {
			clientId: this.clientId,
			redirectUri: this.redirectUri,
			responseType: this.responseType,
			scopes: this.scopes,
			prompt: this.prompt,
			state: this.state,
			codeChallengeMethod: this.codeChallengeMethod,
			codeChallenge,
			extraParams: this.extraParams,
		};
	}

	/** Makes the address of the login page, and keeps it in `url`. */
	async makeAuthUrlAsync(discovery: AuthDiscoveryDocument): Promise<string> {
		const { codeChallenge } = await this.getAuthRequestConfigAsync();
		if (!discovery.authorizationEndpoint) {
			throw new NativeError(
				"ERR_INVALID_ARGUMENT",
				"The discovery document has no authorizationEndpoint",
			);
		}
		if (!this.redirectUri) {
			throw new NativeError("ERR_INVALID_ARGUMENT", "AuthRequest needs a redirectUri");
		}
		const url = new URL(discovery.authorizationEndpoint);
		const params: Record<string, string | undefined> = {
			...this.extraParams,
			client_id: this.clientId,
			redirect_uri: this.redirectUri,
			response_type: this.responseType,
			scope: this.scopes?.length ? this.scopes.join(" ") : this.extraParams.scope,
			prompt: this.prompt ? [this.prompt].flat().join(" ") : this.extraParams.prompt,
			state: this.state,
			code_challenge: codeChallenge,
			code_challenge_method: this.codeChallengeMethod,
		};
		for (const [name, value] of Object.entries(params)) {
			if (value !== undefined && value !== null) url.searchParams.set(name, value);
		}
		this.issuer = discovery.discoveryDocument?.issuer;
		this.url = url.href;
		return this.url;
	}

	/**
	 * Opens the login page and waits for the user. On a website the request has to be loaded before the tap,
	 * with `loadAsync` or `makeAuthUrlAsync`, or the browser may block the window.
	 */
	async promptAsync(
		discovery: AuthDiscoveryDocument,
		{ url, ...options }: AuthRequestPromptOptions = {},
	): Promise<AuthSessionResult> {
		const start = url ?? this.url ?? (await this.makeAuthUrlAsync(discovery));
		if (isDesktop && this.requestState === undefined) await this.prepare();
		const { codeVerifier } = this;
		const stored: Stored | undefined =
			isPhone && !isDesktop && codeVerifier
				? { config: this.config(), codeVerifier, url: start, issuer: this.issuer }
				: undefined;
		const before = stored && localStorage.getItem(STORED);
		if (stored) localStorage.setItem(STORED, JSON.stringify(stored));
		let isLocked = false;
		try {
			const result = await openAuthSessionAsync(start, this.redirectUri, options);
			isLocked = result.type === "locked";
			return this.read(result);
		} finally {
			// The login that is already open still needs its own.
			if (isLocked && before) localStorage.setItem(STORED, before);
			else if (stored) localStorage.removeItem(STORED);
		}
	}

	/** Checks the address that the browser came back to, and takes it apart. */
	parseReturnUrl(url: string): AuthSessionResult {
		const { search, hash } = new URL(url);
		const params: Record<string, string> = {
			...Object.fromEntries(new URLSearchParams(search)),
			...Object.fromEntries(new URLSearchParams(hash.replace(/^#/, ""))),
		};
		let error: AuthError | null = null;
		if (params.state !== this.state) {
			error = new AuthError({
				error: "state_mismatch",
				error_description: "The answer is not for this login, as its state is another one",
			});
		} else if (params.iss && this.issuer && !isSame(params.iss, this.issuer)) {
			// https://www.rfc-editor.org/rfc/rfc9207
			error = new AuthError({
				error: "issuer_mismatch",
				error_description: `The answer is from ${params.iss}, and not from ${this.issuer}`,
			});
		} else if (params.error) {
			error = new AuthError({ ...params, error: params.error });
		}
		return {
			type: error ? "error" : "success",
			error,
			url,
			params,
			authentication: !error && params.access_token ? TokenResponse.fromQueryParams(params) : null,
			errorCode: error?.code ?? null,
		};
	}

	private config(): AuthRequestConfig {
		const { clientId, redirectUri, responseType, scopes, prompt, extraParams, state } = this;
		return { clientId, redirectUri, responseType, scopes, prompt, extraParams, state };
	}

	private read(result: WebBrowserAuthSessionResult): AuthSessionResult {
		return "url" in result ? this.parseReturnUrl(result.url) : { type: result.type };
	}

	/** @internal */
	static async pending(): Promise<{ request: AuthRequest; result: AuthSessionResult } | null> {
		if (!isPhone || isDesktop) return null;
		const stored: Stored | null = JSON.parse(localStorage.getItem(STORED) ?? "null");
		if (!stored) return null;
		const result = await getPendingAuthSessionResultAsync();
		if (!result) return null;
		localStorage.removeItem(STORED);
		const request = new AuthRequest(stored.config);
		request.codeVerifier = stored.codeVerifier;
		request.codeChallenge = await challenge(stored.codeVerifier);
		request.url = stored.url;
		request.issuer = stored.issuer;
		return { request, result: request.read(result) };
	}
}

/** Microsoft writes `{tenantid}` in the address, as it only knows the tenant after the login. */
const isSame = (found: string, wanted: string) => wanted.includes("{") || found === wanted;

/**
 * The login that was open when Android closed the app, which it does if it needs the memory for the browser.
 * Ask for it when the app starts, and finish it like the answer to `promptAsync`. Null if there is none.
 */
export const getPendingAuthRequestAsync = (): Promise<{
	request: AuthRequest;
	result: AuthSessionResult;
} | null> => AuthRequest.pending();
