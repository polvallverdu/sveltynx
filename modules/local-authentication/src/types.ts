export type LocalAuthenticationResult =
	{ success: true } | { success: false; error: LocalAuthenticationError; warning?: string };

export enum AuthenticationType {
	FINGERPRINT = 1,
	FACIAL_RECOGNITION = 2,
	/** Android only. */
	IRIS = 3,
}

export enum SecurityLevel {
	/** The phone opens without asking. */
	NONE = 0,
	/** A PIN, a pattern or a password. */
	SECRET = 1,
	/** Such as a face that a photo could pass for. iPhones have none. */
	BIOMETRIC_WEAK = 2,
	BIOMETRIC_STRONG = 3,
}

export type BiometricsSecurityLevel = "weak" | "strong";

export type LocalAuthenticationOptions = {
	/** Why you ask. The default is "Authenticate". */
	promptMessage?: string;
	/** Android only. */
	promptSubtitle?: string;
	/** Android only. */
	promptDescription?: string;
	/** On Android it shows only with `disableDeviceFallback`. The default is "Cancel". */
	cancelLabel?: string;
	/** Takes only a fingerprint or a face, and not the phone's code. */
	disableDeviceFallback?: boolean;
	/** Whether a recognized face still needs a tap. Android only, and true by default. */
	requireConfirmation?: boolean;
	/** The weakest kind of fingerprint or face to take. Android only, and "weak" by default. */
	biometricsSecurityLevel?: BiometricsSecurityLevel;
	/** The button that asks for the code after a failed try. iOS only. An empty one hides it. */
	fallbackLabel?: string;
};

export type LocalAuthenticationError =
	| "not_enrolled"
	| "user_cancel"
	| "app_cancel"
	| "not_available"
	| "lockout"
	| "no_space"
	| "timeout"
	| "unable_to_process"
	| "unknown"
	| "system_cancel"
	| "user_fallback"
	| "invalid_context"
	| "passcode_not_set"
	| "authentication_failed";
