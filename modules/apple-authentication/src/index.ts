import { NativeError, nativeModule, type Subscription } from "sveltynx/module";
import {
	type AppleAuthenticationCredential,
	type AppleAuthenticationCredentialState,
	type AppleAuthenticationFullName,
	type AppleAuthenticationFullNameFormatStyle,
	AppleAuthenticationOperation,
	type AppleAuthenticationRefreshOptions,
	type AppleAuthenticationSignInOptions,
	type AppleAuthenticationSignOutOptions,
} from "./types.js";

export type { Subscription } from "sveltynx/module";
export * from "./types.js";

const apple = nativeModule("AppleAuthentication");

function available() {
	if (apple.isAvailable) return apple;
	throw new NativeError(
		"ERR_UNAVAILABLE",
		"Only Apple's systems have this. Elsewhere use Apple's login page, with @sveltynx/auth-session",
	);
}

async function request(
	requestedOperation: AppleAuthenticationOperation,
	{ requestedScopes = [], ...options }: AppleAuthenticationSignInOptions & { user?: string } = {},
): Promise<AppleAuthenticationCredential> {
	return available().callAsync("request", { ...options, requestedScopes, requestedOperation });
}

/** Whether `signInAsync` works here. It does not on Android or on a website. */
export const isAvailableAsync = async (): Promise<boolean> =>
	apple.isAvailable && apple.callAsync<boolean>("isAvailable");

/** Asks the user to sign in with Apple. Fails with `ERR_REQUEST_CANCELED` if they do not want to. */
export const signInAsync = (
	options?: AppleAuthenticationSignInOptions,
): Promise<AppleAuthenticationCredential> => request(AppleAuthenticationOperation.LOGIN, options);

/** Asks a user who signed in before to do so again. */
export const refreshAsync = (
	options: AppleAuthenticationRefreshOptions,
): Promise<AppleAuthenticationCredential> => request(AppleAuthenticationOperation.REFRESH, options);

/** Apple has no signing out, so this does little. End the session on your server. */
export const signOutAsync = (
	options: AppleAuthenticationSignOutOptions,
): Promise<AppleAuthenticationCredential> => request(AppleAuthenticationOperation.LOGOUT, options);

/** Whether the user still lets the app sign in. Ask when the app starts. */
export const getCredentialStateAsync = async (
	user: string,
): Promise<AppleAuthenticationCredentialState> => available().callAsync("credentialState", user);

/** Writes a name as people do in the user's language. */
export const formatFullName = (
	fullName: AppleAuthenticationFullName,
	formatStyle: AppleAuthenticationFullNameFormatStyle = "default",
): string => available().call("formatFullName", { ...fullName }, formatStyle);

/** Hears when the user takes it back, in the settings of the phone. */
export const addRevokeListener = (listener: () => void): Subscription =>
	apple.isAvailable ? apple.on("revoked", listener) : { remove() {} };
