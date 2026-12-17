import { dismissAuthSession } from "@sveltynx/web-browser";
import { nativeModule } from "sveltynx/module";
import { AuthRequest, type AuthRequestConfig } from "./auth-request.js";
import { type IssuerOrDiscovery, resolveDiscoveryAsync } from "./discovery.js";
import { isPhone, isServer } from "./platform.js";

export {
	type AuthDiscoveryDocument,
	AuthRequest,
	type AuthRequestConfig,
	type AuthRequestPromptOptions,
	type AuthSessionResult,
	CodeChallengeMethod,
	getPendingAuthRequestAsync,
	Prompt,
	ResponseType,
} from "./auth-request.js";
export * from "./discovery.js";
export * from "./errors.js";
export * from "./tokens.js";

export interface AuthSessionRedirectUriOptions {
	/** Where in the app or the website, such as `auth`. */
	path?: string;
	/** The app's `scheme` without it. */
	scheme?: string;
	queryParams?: Record<string, string | undefined>;
	/** Makes `my-app:///auth` in place of `my-app://auth`. */
	isTripleSlashed?: boolean;
	/** On a website, makes `http://192.168.1.2` be `http://localhost`, which more login servers take. */
	preferLocalhost?: boolean;
	/** The whole address on a phone, for a login server that wants a certain one. */
	native?: string;
}

/**
 * The address that a login comes back to: `my-app://auth` in the app, and `https://example.com/auth` on the
 * website. The login server has to know both.
 */
export function makeRedirectUri({
	path = "",
	scheme,
	queryParams = {},
	isTripleSlashed = false,
	preferLocalhost = false,
	native,
}: AuthSessionRedirectUriOptions = {}): string {
	if (isServer()) return "";
	if (isPhone && native) return native;
	const query = new URLSearchParams(
		Object.entries(queryParams).filter((pair): pair is [string, string] => pair[1] !== undefined),
	).toString();
	const end = path.replace(/^\/+/, "") + (query && `?${query}`);
	if (isPhone) {
		const name = scheme ?? nativeModule("WebBrowser").call<string>("scheme");
		return `${name}:${isTripleSlashed ? "///" : "//"}${end}`;
	}
	const origin = preferLocalhost
		? location.origin.replace(/\/\/\d+(\.\d+){3}/, "//localhost")
		: location.origin;
	return `${origin}/${end}`;
}

/** Makes a request that is ready for `promptAsync`, right after a tap. */
export async function loadAsync(
	config: AuthRequestConfig,
	issuerOrDiscovery: IssuerOrDiscovery,
): Promise<AuthRequest> {
	const request = new AuthRequest(config);
	await request.makeAuthUrlAsync(await resolveDiscoveryAsync(issuerOrDiscovery));
	return request;
}

/** Closes the login. `promptAsync` answers with `dismiss`. */
export const dismiss = (): void => dismissAuthSession();
