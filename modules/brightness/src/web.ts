import {
	NativeError,
	Permission,
	type PermissionResponse,
	PermissionStatus,
} from "sveltynx/module";
import { type BrightnessEvent, BrightnessMode } from "./types.js";

export { type PermissionResponse, PermissionStatus } from "sveltynx/module";
export * from "./types.js";

const noPermission: PermissionResponse = {
	status: PermissionStatus.UNDETERMINED,
	canAskAgain: true,
	granted: false,
	expires: "never",
};

const unavailable = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property expo-brightness.${name} is not available on web, are you sure you've linked all the native dependencies properly?`,
	);

const clamp = (value: number, name: string) => {
	const clamped = Math.max(0, Math.min(value, 1));
	if (Number.isNaN(clamped)) throw new TypeError(`${name} cannot be called with ${value}`);
	return clamped;
};

/** A browser cannot change the brightness. */
export async function isAvailableAsync(): Promise<boolean> {
	return false;
}

export async function getBrightnessAsync(): Promise<number> {
	throw unavailable("getBrightnessAsync");
}

export async function setBrightnessAsync(_brightnessValue: number): Promise<void> {
	throw unavailable("setBrightnessAsync");
}

export async function getSystemBrightnessAsync(): Promise<number> {
	return getBrightnessAsync();
}

export async function setSystemBrightnessAsync(brightnessValue: number): Promise<void> {
	return setBrightnessAsync(clamp(brightnessValue, "setSystemBrightnessAsync"));
}

export async function restoreSystemBrightnessAsync(): Promise<void> {}

export async function isUsingSystemBrightnessAsync(): Promise<boolean> {
	return false;
}

export async function getSystemBrightnessModeAsync(): Promise<BrightnessMode> {
	return BrightnessMode.UNKNOWN;
}

export async function setSystemBrightnessModeAsync(
	_brightnessMode: BrightnessMode,
): Promise<void> {}

export async function getPermissionsAsync(): Promise<PermissionResponse> {
	return noPermission;
}

export async function requestPermissionsAsync(): Promise<PermissionResponse> {
	return noPermission;
}

export function addBrightnessListener(_listener: (event: BrightnessEvent) => void): {
	remove(): void;
} {
	return { remove() {} };
}

/** The permission to change the brightness of the phone. Read `granted` or `current` in a component, and call `request()`. */
export class BrightnessPermission extends Permission {
	constructor() {
		super({ get: getPermissionsAsync, request: requestPermissionsAsync });
	}
}
