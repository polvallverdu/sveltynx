import { device } from "sveltynx/device";
import { NativeError, nativeModule } from "sveltynx/module";
import type {
	AppleAppStoreEnvironment,
	ApplicationReleaseType,
	PushNotificationServiceEnvironment,
} from "./types.js";

export * from "./types.js";

type Info = {
	applicationName?: string | null;
	applicationId?: string | null;
	nativeApplicationVersion?: string | null;
	nativeBuildVersion?: string | null;
	androidId?: string | null;
};

const application = nativeModule("Application");

/** Those of Expo are `null` where the app does not have the module. */
const info = (() => {
	try {
		return application.call<Info>("info");
	} catch {
		return {};
	}
})();

/** The version that the store shows. */
export const nativeApplicationVersion: string | null = info.nativeApplicationVersion || null;

/** The number of the build. On Android it is the version code. */
export const nativeBuildVersion: string | null = info.nativeBuildVersion || null;

/** The name under the icon. */
export const applicationName: string | null = info.applicationName || null;

/** The package name on Android, and the bundle identifier on iOS and macOS. */
export const applicationId: string | null = info.applicationId || null;

const unavailable = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property expo-application.${name} is not available on ${device.platform}, are you sure you've linked all the native dependencies properly?`,
	);

/** Only on Android. It is the same for every app of the user, until the phone is reset. */
export function getAndroidId(): string {
	if (device.platform !== "android") throw unavailable("androidId");
	return info.androidId as string;
}

/** Only on Android. What the Play Store gave when it installed the app, such as `utm_source=...`. */
export async function getInstallReferrerAsync(): Promise<string> {
	if (device.platform !== "android") throw unavailable("getInstallReferrerAsync");
	return application.callAsync("installReferrer");
}

/** Only on iOS. */
export async function getIosIdForVendorAsync(): Promise<string | null> {
	if (device.platform !== "ios") throw unavailable("getIosIdForVendorAsync");
	return application.callAsync("iosIdForVendor");
}

/** Only on iOS. */
export async function getIosApplicationReleaseTypeAsync(): Promise<ApplicationReleaseType> {
	if (device.platform !== "ios") throw unavailable("getApplicationReleaseTypeAsync");
	return application.callAsync("applicationReleaseType");
}

/** Only on iOS. */
export async function getAppleStoreEnvironmentAsync(): Promise<AppleAppStoreEnvironment> {
	if (device.platform !== "ios") throw unavailable("getStoreEnvironmentAsync");
	return application.callAsync("storeEnvironment");
}

/** Only on iOS. */
export async function getIosPushNotificationServiceEnvironmentAsync(): Promise<PushNotificationServiceEnvironment> {
	if (device.platform !== "ios") throw unavailable("getPushNotificationServiceEnvironmentAsync");
	return application.callAsync("pushNotificationServiceEnvironment");
}

export async function getInstallationTimeAsync(): Promise<Date> {
	return new Date(await application.callAsync<number>("installationTime"));
}

/** On Android, and on macOS, where it is when the app's bundle was put in place. */
export async function getLastUpdateTimeAsync(): Promise<Date> {
	if (device.platform !== "android" && device.platform !== "desktop") {
		throw unavailable("getLastUpdateTimeAsync");
	}
	return new Date(await application.callAsync<number>("lastUpdateTime"));
}
