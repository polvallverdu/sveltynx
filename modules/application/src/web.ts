import { NativeError } from "sveltynx/module";

export * from "./types.js";

/** A page is not installed, so all of these are `null`, as in Expo. */
export const nativeApplicationVersion: string | null = null;
export const nativeBuildVersion: string | null = null;
export const applicationName: string | null = null;
export const applicationId: string | null = null;

const unavailable = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property expo-application.${name} is not available on web, are you sure you've linked all the native dependencies properly?`,
	);

export function getAndroidId(): string {
	throw unavailable("androidId");
}

export async function getInstallReferrerAsync(): Promise<string> {
	throw unavailable("getInstallReferrerAsync");
}

export async function getIosIdForVendorAsync(): Promise<string | null> {
	throw unavailable("getIosIdForVendorAsync");
}

export async function getIosApplicationReleaseTypeAsync(): Promise<never> {
	throw unavailable("getApplicationReleaseTypeAsync");
}

export async function getAppleStoreEnvironmentAsync(): Promise<never> {
	throw unavailable("getStoreEnvironmentAsync");
}

export async function getIosPushNotificationServiceEnvironmentAsync(): Promise<never> {
	throw unavailable("getPushNotificationServiceEnvironmentAsync");
}

/** Expo gives `null` here, so this is the start of 1970. */
export async function getInstallationTimeAsync(): Promise<Date> {
	return new Date(0);
}

export async function getLastUpdateTimeAsync(): Promise<Date> {
	throw unavailable("getLastUpdateTimeAsync");
}
