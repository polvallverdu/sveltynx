import { device } from "sveltynx/device";
import { nativeModule, Permission, type Subscription } from "sveltynx/module";
import * as Pedometer from "./pedometer.js";
import DeviceSensor, { type Backend, setPlatform } from "./sensor.js";
import type {
	AccelerometerMeasurement,
	BarometerMeasurement,
	DeviceMotionMeasurement,
	GyroscopeMeasurement,
	LightSensorMeasurement,
	MagnetometerMeasurement,
	MagnetometerUncalibratedMeasurement,
} from "./types.js";

export {
	type PermissionResponse,
	PermissionStatus,
	type Subscription,
} from "./sensor.js";
export * from "./types.js";
export { DeviceSensor, Pedometer };

setPlatform(device.platform);

const sensors = nativeModule("Sensors");

/** A sensor of the phone. Its event has the name that Kotlin and Swift use. */
function native<Measurement>(
	name: string,
	extra: Partial<Backend<Measurement>> = {},
): Backend<Measurement> {
	return {
		isAvailable: () => sensors.callAsync("isAvailable", name),
		listen: (listener): Subscription => sensors.on(name, listener),
		setUpdateInterval: (intervalMs) => {
			// The desktop host has no synchronous calls, and no sensors whose interval could change.
			if (device.platform !== "desktop") sensors.call("setUpdateInterval", name, intervalMs);
		},
		...extra,
	};
}

export const Accelerometer = new DeviceSensor<AccelerometerMeasurement>(native("accelerometer"));

export const Barometer = new DeviceSensor<BarometerMeasurement>(native("barometer"));

export const Gyroscope = new DeviceSensor<GyroscopeMeasurement>(native("gyroscope"));

export const LightSensor = new DeviceSensor<LightSensorMeasurement>(native("light"));

export const Magnetometer = new DeviceSensor<MagnetometerMeasurement>(native("magnetometer"));

export const MagnetometerUncalibrated = new DeviceSensor<MagnetometerUncalibratedMeasurement>(
	native("magnetometerUncalibrated"),
);

/** The same gravity that Android's `GRAVITY_EARTH` is, in m/s². */
const GRAVITY = 9.80665;

class DeviceMotionSensor extends DeviceSensor<DeviceMotionMeasurement> {
	Gravity: number = GRAVITY;
}

export const DeviceMotion = new DeviceMotionSensor(
	native(
		"deviceMotion",
		device.platform === "ios"
			? {
					getPermissions: Pedometer.getPermissionsAsync,
					requestPermissions: Pedometer.requestPermissionsAsync,
				}
			: {},
	),
);

/** The permission to count the steps (`ACTIVITY_RECOGNITION` on Android). Read `granted` or `current` in a component, and call `request()`. */
export class PedometerPermission extends Permission {
	constructor() {
		super({ get: Pedometer.getPermissionsAsync, request: Pedometer.requestPermissionsAsync });
	}
}
