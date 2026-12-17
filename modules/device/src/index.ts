import { device } from "sveltynx/device";
import { NativeError, nativeModule } from "sveltynx/module";
import { DeviceType } from "./types.js";

export { DeviceType };

type Info = {
	isDevice?: boolean;
	brand?: string | null;
	manufacturer?: string | null;
	modelId?: string | null;
	modelName?: string | null;
	designName?: string | null;
	productName?: string | null;
	deviceType?: DeviceType | null;
	deviceYearClass?: number | null;
	totalMemory?: number | null;
	supportedCpuArchitectures?: string[] | null;
	osName?: string | null;
	osVersion?: string | null;
	osBuildId?: string | null;
	osInternalBuildId?: string | null;
	osBuildFingerprint?: string | null;
	platformApiLevel?: number | null;
	deviceName?: string | null;
};

const native = nativeModule("Device");

/** These are `null` where the app does not have the module, as in Expo. */
const info = (() => {
	try {
		return native.call<Info>("info");
	} catch {
		return {};
	}
})();

const unavailable = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property expo-device.${name} is not available on ${device.platform}, are you sure you've linked all the native dependencies properly?`,
	);

/** `false` in an emulator or a simulator. */
export const isDevice: boolean = info.isDevice ?? true;
export const brand: string | null = info.brand ?? null;
export const manufacturer: string | null = info.manufacturer ?? null;
/** Only on iOS, such as `iPhone7,2`. */
export const modelId: string | null = info.modelId || null;
export const modelName: string | null = info.modelName ?? null;
/** Only on Android. */
export const designName: string | null = info.designName || null;
/** Only on Android. */
export const productName: string | null = info.productName || null;
export const deviceType: DeviceType | null = info.deviceType ?? null;
/** The year when a phone like this was new, going by its memory, processor and screen. */
export const deviceYearClass: number | null = info.deviceYearClass ?? null;
/** In bytes. */
export const totalMemory: number | null = info.totalMemory ?? null;
export const supportedCpuArchitectures: string[] | null = info.supportedCpuArchitectures ?? null;
export const osName: string | null = info.osName ?? null;
export const osVersion: string | null = info.osVersion ?? null;
export const osBuildId: string | null = info.osBuildId ?? null;
export const osInternalBuildId: string | null = info.osInternalBuildId ?? null;
/** Only on Android. */
export const osBuildFingerprint: string | null = info.osBuildFingerprint || null;
/** Only on Android. */
export const platformApiLevel: number | null = info.platformApiLevel || null;
/** What the user called the phone. From Android 12 on it needs the phone to allow it. */
export const deviceName: string | null = info.deviceName ?? null;

export async function getDeviceTypeAsync(): Promise<DeviceType> {
	return native.callAsync("getDeviceType");
}

/** In milliseconds, without the time that the phone slept. */
export async function getUptimeAsync(): Promise<number> {
	return native.callAsync("getUptime");
}

/** What the app may use, in bytes. */
export async function getMaxMemoryAsync(): Promise<number> {
	const maxMemory = await native.callAsync<number>("getMaxMemory");
	return maxMemory === -1 ? Number.MAX_SAFE_INTEGER : maxMemory;
}

/** Only checks the usual signs, so it is not a proof. */
export async function isRootedExperimentalAsync(): Promise<boolean> {
	return native.callAsync("isRooted");
}

/** Only on Android. It needs `android.permission.REQUEST_INSTALL_PACKAGES` in the app's manifest. */
export async function isSideLoadingEnabledAsync(): Promise<boolean> {
	if (device.platform !== "android") throw unavailable("isSideLoadingEnabledAsync");
	return native.callAsync("isSideLoadingEnabled");
}

/** Only on Android. It is empty elsewhere. */
export async function getPlatformFeaturesAsync(): Promise<string[]> {
	if (device.platform !== "android") return [];
	return native.callAsync("getPlatformFeatures");
}

/** Only on Android. It is `false` elsewhere. */
export async function hasPlatformFeatureAsync(feature: string): Promise<boolean> {
	if (device.platform !== "android") return false;
	return native.callAsync("hasPlatformFeature", feature);
}
