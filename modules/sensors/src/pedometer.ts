import { device } from "sveltynx/device";
import { nativeModule, type PermissionResponse, type Subscription } from "sveltynx/module";
import { defaultPermissionsResponse } from "./sensor.js";

export {
	type PermissionResponse,
	PermissionStatus,
	type Subscription,
} from "./sensor.js";

export type PedometerResult = {
	steps: number;
};

export type PedometerUpdateCallback = (result: PedometerResult) => void;

const sensors = nativeModule("Sensors");

/** A Mac has no step counter, so the desktop host answers that it is denied. */
const hasNativePermission = () =>
	device.platform === "android" || device.platform === "ios" || device.platform === "desktop";

/** Counts the steps from now on. Android needs the permission to see the physical activity. */
export function watchStepCount(callback: PedometerUpdateCallback): Subscription {
	return sensors.on("pedometer", callback);
}

/**
 * Whether Google Play services can record the steps for `getStepCountAsync`. Only on Android, with
 * `sensors.pedometerPlayServicesEnabled` in sveltynx.config.js.
 */
export async function isRecordingAvailableAsync(): Promise<boolean> {
	return device.platform === "android" ? sensors.callAsync("isRecordingAvailable") : false;
}

/** Android starts to record the steps, which `getStepCountAsync` then gives. Nothing elsewhere. */
export async function subscribeRecordingAsync(): Promise<void> {
	if (device.platform === "android") await sensors.callAsync("subscribeRecording");
}

export async function unsubscribeRecordingAsync(): Promise<void> {
	if (device.platform === "android") await sensors.callAsync("unsubscribeRecording");
}

/** On Android, the steps recorded since `subscribeRecordingAsync`, as Expo with Google Play services. */
export async function getStepCountAsync(start: Date, end: Date): Promise<PedometerResult> {
	if (!(start <= end)) throw new Error("Pedometer: The start date must precede the end date.");
	return sensors.callAsync("getStepCount", start.getTime(), end.getTime());
}

export async function isAvailableAsync(): Promise<boolean> {
	return sensors.callAsync("isAvailable", "pedometer");
}

export async function getPermissionsAsync(): Promise<PermissionResponse> {
	return hasNativePermission()
		? sensors.callAsync("getPedometerPermissions")
		: defaultPermissionsResponse;
}

export async function requestPermissionsAsync(): Promise<PermissionResponse> {
	return hasNativePermission()
		? sensors.callAsync("requestPedometerPermissions")
		: defaultPermissionsResponse;
}
