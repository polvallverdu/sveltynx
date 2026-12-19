import { device } from "sveltynx/device";
import {
	nativeModule,
	Permission,
	type PermissionResponse,
	type Subscription,
} from "sveltynx/module";
import { type BrightnessEvent, BrightnessMode } from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const brightness = nativeModule("Brightness");

const clamp = (value: number, name: string) => {
	const clamped = Math.max(0, Math.min(value, 1));
	if (Number.isNaN(clamped)) throw new TypeError(`${name} cannot be called with ${value}`);
	return clamped;
};

export async function isAvailableAsync(): Promise<boolean> {
	return brightness.isAvailable;
}

/** The brightness of the app's window, from 0 to 1. The system's, if the app has not set one. */
export async function getBrightnessAsync(): Promise<number> {
	return brightness.callAsync("getBrightness");
}

/** Sets the brightness of the app's window. It goes back when the app is closed. */
export async function setBrightnessAsync(brightnessValue: number): Promise<void> {
	await brightness.callAsync("setBrightness", clamp(brightnessValue, "setBrightnessAsync"));
}

/** The display's brightness. macOS exposes window dimming through `getBrightnessAsync`. */
export async function getSystemBrightnessAsync(): Promise<number> {
	if (device.platform !== "android" && device.platform !== "desktop") return getBrightnessAsync();
	return brightness.callAsync("getSystemBrightness");
}

/**
 * Changes the brightness of the phone. It needs the permission to change the settings. On iOS it
 * is the brightness of the app. On macOS, use `setBrightnessAsync` for window dimming.
 */
export async function setSystemBrightnessAsync(brightnessValue: number): Promise<void> {
	const value = clamp(brightnessValue, "setSystemBrightnessAsync");
	if (device.platform !== "android" && device.platform !== "desktop")
		return setBrightnessAsync(value);
	await brightness.callAsync("setSystemBrightness", value);
}

/** Lets the app use the phone's brightness again. Only on Android. */
export async function restoreSystemBrightnessAsync(): Promise<void> {
	if (device.platform !== "android") return;
	await brightness.callAsync("restoreSystemBrightness");
}

/** Whether the app uses the phone's brightness. Only on Android, and `false` elsewhere. */
export async function isUsingSystemBrightnessAsync(): Promise<boolean> {
	if (device.platform !== "android") return false;
	return brightness.callAsync("isUsingSystemBrightness");
}

/** Only on Android. `BrightnessMode.UNKNOWN` elsewhere. */
export async function getSystemBrightnessModeAsync(): Promise<BrightnessMode> {
	if (device.platform !== "android") return BrightnessMode.UNKNOWN;
	return brightness.callAsync("getSystemBrightnessMode");
}

/** Only on Android. It needs the permission to change the settings. */
export async function setSystemBrightnessModeAsync(brightnessMode: BrightnessMode): Promise<void> {
	if (device.platform !== "android" || brightnessMode === BrightnessMode.UNKNOWN) return;
	await brightness.callAsync("setSystemBrightnessMode", brightnessMode);
}

/** On Android this is the permission to change the settings. */
export async function getPermissionsAsync(): Promise<PermissionResponse> {
	return brightness.callAsync("getPermissions");
}

/** On Android it opens the settings where the user gives the permission. */
export async function requestPermissionsAsync(): Promise<PermissionResponse> {
	return brightness.callAsync("requestPermissions");
}

/** Reports brightness changes on iOS and window dimming changes on macOS. */
export function addBrightnessListener(listener: (event: BrightnessEvent) => void): Subscription {
	if (device.platform === "android") return { remove() {} };
	return brightness.on("change", listener);
}

/** The permission to change the brightness of the phone. Read `granted` or `current` in a component, and call `request()`. */
export class BrightnessPermission extends Permission {
	constructor() {
		super({ get: getPermissionsAsync, request: requestPermissionsAsync });
	}
}
