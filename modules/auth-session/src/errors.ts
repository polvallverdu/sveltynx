import { NativeError } from "sveltynx/module";

export interface ResponseErrorConfig {
	error: string;
	error_description?: string;
	error_uri?: string;
	[name: string]: unknown;
}
export interface AuthErrorConfig extends ResponseErrorConfig {
	state?: string;
}

/** What the login server said is wrong. `code` is its `error`, such as `access_denied`. */
export class ResponseError extends NativeError {
	override name = "ResponseError";
	readonly description?: string;
	readonly uri?: string;
	readonly params: ResponseErrorConfig;

	constructor(params: ResponseErrorConfig) {
		const { error, error_description: description, error_uri: uri } = params;
		super(error, description ? `${description} (${error})` : `The login server said "${error}"`);
		this.description = description;
		this.uri = uri;
		this.params = params;
	}
}

/** The login did not work, or its answer is not for this request. */
export class AuthError extends ResponseError {
	override name = "AuthError";
	readonly state?: string;

	constructor(params: AuthErrorConfig) {
		super(params);
		this.state = params.state;
	}
}

/** The server did not give a token. */
export class TokenError extends ResponseError {
	override name = "TokenError";
}
