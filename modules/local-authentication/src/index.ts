import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";
import type {
	AuthenticationType,
	LocalAuthenticationOptions,
	LocalAuthenticationResult,
	SecurityLevel,
} from "./types.js";

export * from "./types.js";

const native = nativeModule("LocalAuthentication");

/** Whether the phone can read a fingerprint or a face. */
export const hasHardwareAsync = (): Promise<boolean> => native.callAsync("hasHardware");

export const supportedAuthenticationTypesAsync = (): Promise<AuthenticationType[]> =>
	native.callAsync("types");

/** Whether the user set up a fingerprint or a face. */
export const isEnrolledAsync = (): Promise<boolean> => native.callAsync("isEnrolled");

export const getEnrolledLevelAsync = (): Promise<SecurityLevel> => native.callAsync("level");

/** Asks the user. A "no" is a result with an `error`, and not something thrown. */
export async function authenticateAsync(
	options: LocalAuthenticationOptions = {},
): Promise<LocalAuthenticationResult> {
	if (
		"promptMessage" in options &&
		(typeof options.promptMessage !== "string" || !options.promptMessage)
	) {
		throw new Error(
			"LocalAuthentication.authenticateAsync : `options.promptMessage` must be a non-empty string.",
		);
	}
	return native.callAsync("authenticate", {
		...options,
		promptMessage: options.promptMessage || "Authenticate",
		cancelLabel: options.cancelLabel || "Cancel",
	});
}

/** Closes the question. `authenticateAsync` gives `user_cancel`. Android only. */
export async function cancelAuthenticate(): Promise<void> {
	if (device.platform !== "android") {
		throw new Error("LocalAuthentication.cancelAuthenticate is only on Android");
	}
	await native.callAsync("cancel");
}
