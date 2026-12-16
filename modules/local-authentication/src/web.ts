import {
	type AuthenticationType,
	type LocalAuthenticationOptions,
	type LocalAuthenticationResult,
	SecurityLevel,
} from "./types.js";

export * from "./types.js";

/** A browser asks for a fingerprint only to sign in to a server, with passkeys. */
const refuse = (name: string): never => {
	throw new Error(
		`LocalAuthentication.${name} is not in browsers. hasHardwareAsync() tells if it is`,
	);
};

export const hasHardwareAsync = async (): Promise<boolean> => false;
export const supportedAuthenticationTypesAsync = async (): Promise<AuthenticationType[]> => [];
export const isEnrolledAsync = async (): Promise<boolean> => false;
export const getEnrolledLevelAsync = async (): Promise<SecurityLevel> => SecurityLevel.NONE;
export const authenticateAsync = async (
	_options?: LocalAuthenticationOptions,
): Promise<LocalAuthenticationResult> => refuse("authenticateAsync");
export const cancelAuthenticate = async (): Promise<void> => refuse("cancelAuthenticate");
