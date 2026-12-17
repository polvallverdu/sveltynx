import { ask } from "./request.js";

/** The address of a login server, such as `https://accounts.google.com`. */
export type Issuer = string;

/** What a login server says about itself. */
export interface ProviderMetadata {
	issuer?: Issuer;
	authorization_endpoint: string;
	token_endpoint: string;
	userinfo_endpoint?: string;
	revocation_endpoint?: string;
	registration_endpoint?: string;
	end_session_endpoint?: string;
	jwks_uri?: string;
	scopes_supported?: string[];
	code_challenge_methods_supported?: string[];
	[name: string]: unknown;
}

/** The addresses of a login server. Write them yourself if it has no discovery document. */
export interface DiscoveryDocument {
	/** Where the user signs in. */
	authorizationEndpoint?: string;
	/** Where a code becomes tokens. */
	tokenEndpoint?: string;
	/** Where a token ends. */
	revocationEndpoint?: string;
	/** Says who the user is. */
	userInfoEndpoint?: string;
	/** Where the user signs out. */
	endSessionEndpoint?: string;
	registrationEndpoint?: string;
	discoveryDocument?: ProviderMetadata;
}
export type IssuerOrDiscovery = Issuer | DiscoveryDocument;

export const issuerWithWellKnownUrl = (issuer: Issuer): string =>
	`${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`;

/** Asks a login server for its addresses. */
export async function fetchDiscoveryAsync(issuer: Issuer): Promise<DiscoveryDocument> {
	const found = await ask<ProviderMetadata>(issuerWithWellKnownUrl(issuer), { method: "GET" });
	return {
		discoveryDocument: found,
		authorizationEndpoint: found.authorization_endpoint,
		tokenEndpoint: found.token_endpoint,
		revocationEndpoint: found.revocation_endpoint,
		userInfoEndpoint: found.userinfo_endpoint,
		endSessionEndpoint: found.end_session_endpoint,
		registrationEndpoint: found.registration_endpoint,
	};
}

export const resolveDiscoveryAsync = async (
	issuerOrDiscovery: IssuerOrDiscovery,
): Promise<DiscoveryDocument> =>
	typeof issuerOrDiscovery === "string"
		? fetchDiscoveryAsync(issuerOrDiscovery)
		: issuerOrDiscovery;
