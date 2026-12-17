export const AppleAuthenticationScope = { FULL_NAME: 0, EMAIL: 1 } as const;
export type AppleAuthenticationScope =
	(typeof AppleAuthenticationScope)[keyof typeof AppleAuthenticationScope];

export const AppleAuthenticationOperation = {
	/** Apple decides which of the others it is. */
	IMPLICIT: 0,
	LOGIN: 1,
	REFRESH: 2,
	LOGOUT: 3,
} as const;
export type AppleAuthenticationOperation =
	(typeof AppleAuthenticationOperation)[keyof typeof AppleAuthenticationOperation];

/** What became of a user who signed in. */
export const AppleAuthenticationCredentialState = {
	/** The user took it back. Sign them out. */
	REVOKED: 0,
	AUTHORIZED: 1,
	NOT_FOUND: 2,
	/** The app went to another developer's account. */
	TRANSFERRED: 3,
} as const;
export type AppleAuthenticationCredentialState =
	(typeof AppleAuthenticationCredentialState)[keyof typeof AppleAuthenticationCredentialState];

/** Whether Apple believes that a person is there. */
export const AppleAuthenticationUserDetectionStatus = {
	UNSUPPORTED: 0,
	UNKNOWN: 1,
	LIKELY_REAL: 2,
} as const;
export type AppleAuthenticationUserDetectionStatus =
	(typeof AppleAuthenticationUserDetectionStatus)[keyof typeof AppleAuthenticationUserDetectionStatus];

export interface AppleAuthenticationSignInOptions {
	/** What you want to know. Apple gives it only the first time, and the user may say no. */
	requestedScopes?: AppleAuthenticationScope[];
	/** Comes back as it is. */
	state?: string;
	/** Comes back inside the token. Your server makes it, and takes it once. */
	nonce?: string;
}
export interface AppleAuthenticationRefreshOptions {
	user: string;
	requestedScopes?: AppleAuthenticationScope[];
	state?: string;
}
export interface AppleAuthenticationSignOutOptions {
	user: string;
	state?: string;
}

export interface AppleAuthenticationFullName {
	namePrefix: string | null;
	givenName: string | null;
	middleName: string | null;
	familyName: string | null;
	nameSuffix: string | null;
	nickname: string | null;
}
export type AppleAuthenticationFullNameFormatStyle =
	"default" | "short" | "medium" | "long" | "abbreviated";

export interface AppleAuthenticationCredential {
	/** Never changes, and is the same in all apps of your team. */
	user: string;
	state: string | null;
	/** Only the first time. Keep it, as Apple does not give it again. */
	fullName: AppleAuthenticationFullName | null;
	/** Only the first time. It may be an address of Apple that forwards to the user. */
	email: string | null;
	realUserStatus: AppleAuthenticationUserDetectionStatus;
	/** A JWT. Your server checks it, to know who the user is. */
	identityToken: string | null;
	/** Your server can exchange it for tokens, within five minutes. */
	authorizationCode: string | null;
}
