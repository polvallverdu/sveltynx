export interface ConfigureParams {
	/**
	 * The client ID of type "Web application" of your Google project. Your server gets tokens for it. It is
	 * no secret, unlike the client secret next to it, which must not be in the app.
	 */
	webClientId: string;
	/**
	 * Only for the macOS app: the client ID of type "iOS" in the same Google project, which Google also
	 * gives to Mac apps. The sign-in comes back to its reversed form,
	 * `com.googleusercontent.apps.<id>:/oauth2redirect`, and the token is still for `webClientId`.
	 */
	desktopClientId?: string;
	/** Shows only the accounts of one Google Workspace, such as `example.com`. Check `hd` on your server. */
	hostedDomain?: string;
}
export interface SignInParams {
	/** Comes back inside the token. Your server makes it, and takes it once. */
	nonce?: string;
}
export interface HasPlayServicesParams {
	/** Shows the user how to update Google Play services. True without it. */
	showPlayServicesUpdateDialog?: boolean;
}

export interface User {
	user: {
		/** Never changes, unlike the email address. */
		id: string;
		email: string;
		name: string | null;
		givenName: string | null;
		familyName: string | null;
		photo: string | null;
	};
	/** What your server checks, to know that all of this is true. */
	idToken: string;
}

export interface SignInSuccessResponse {
	type: "success";
	data: User;
}
export interface CancelledResponse {
	type: "cancelled";
	data: null;
}
export interface NoSavedCredentialFound {
	type: "noSavedCredentialFound";
	data: null;
}
export type SignInResponse = SignInSuccessResponse | CancelledResponse;
export type SignInSilentlyResponse = SignInResponse | NoSavedCredentialFound;

/** The `code` of an error. */
export const statusCodes = {
	SIGN_IN_CANCELLED: "SIGN_IN_CANCELLED",
	IN_PROGRESS: "IN_PROGRESS",
	PLAY_SERVICES_NOT_AVAILABLE: "PLAY_SERVICES_NOT_AVAILABLE",
	/** The phone has no Google account. */
	SIGN_IN_REQUIRED: "SIGN_IN_REQUIRED",
	/** Google does not know the app: the package name, its key or the client ID is wrong. */
	DEVELOPER_ERROR: "DEVELOPER_ERROR",
} as const;

export const isErrorWithCode = (error: unknown): error is Error & { code: string } =>
	error instanceof Error && "code" in error;
export const isSuccessResponse = (
	response: SignInSilentlyResponse,
): response is SignInSuccessResponse => response.type === "success";
export const isCancelledResponse = (
	response: SignInSilentlyResponse,
): response is CancelledResponse => response.type === "cancelled";
export const isNoSavedCredentialFoundResponse = (
	response: SignInSilentlyResponse,
): response is NoSavedCredentialFound => response.type === "noSavedCredentialFound";

export interface GoogleSigninModule {
	/** Whether the app can use this. It can on Android and macOS, not on a website or an iPhone. */
	readonly isAvailable: boolean;
	/** Call it once, before the others. */
	configure(params: ConfigureParams): void;
	/** Fails with `PLAY_SERVICES_NOT_AVAILABLE` on a phone without Google. */
	hasPlayServices(params?: HasPlayServicesParams): Promise<boolean>;
	/** Shows the accounts of the phone, and waits for the user to choose one. */
	signIn(params?: SignInParams): Promise<SignInResponse>;
	/** Signs in who did so before on this phone, without a question if there is only one account. */
	signInSilently(params?: SignInParams): Promise<SignInSilentlyResponse>;
	/** Makes `signInSilently` ask again. Your server has a session of its own to end. */
	signOut(): Promise<null>;
}
