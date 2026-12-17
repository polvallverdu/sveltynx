/// <reference lib="dom" />
import {
	Permission,
	type PermissionResponse,
	PermissionStatus,
	type Subscription,
} from "sveltynx/module";
import DeviceSensor, { type Backend } from "./sensor.js";
import type {
	AccelerometerMeasurement,
	BarometerMeasurement,
	DeviceMotionMeasurement,
	GyroscopeMeasurement,
	LightSensorMeasurement,
	Listener,
	MagnetometerMeasurement,
	MagnetometerUncalibratedMeasurement,
} from "./types.js";
import { DeviceMotionOrientation } from "./types.js";

export {
	type PermissionResponse,
	PermissionStatus,
	type Subscription,
} from "./sensor.js";
export * from "./types.js";
export { DeviceSensor };

const GRAVITY = 9.80665;
const RADIANS = Math.PI / 180;

/** What iOS Safari adds: the page has to ask for the motion, in a tap. */
type Motion = {
	requestPermission?: () => Promise<"granted" | "denied" | "default">;
};
const motionClass = (): Motion | undefined =>
	typeof DeviceMotionEvent === "undefined" ? undefined : (DeviceMotionEvent as unknown as Motion);

const hasWindow = () => typeof window !== "undefined";
const isIOS = () =>
	typeof navigator !== "undefined" && /iPad|iPhone|iPod/.test(navigator.userAgent);

const response = (status: PermissionStatus, canAskAgain: boolean): PermissionResponse => ({
	status,
	expires: "never",
	granted: status === PermissionStatus.GRANTED,
	canAskAgain,
});

async function getPermissions(): Promise<PermissionResponse> {
	const status = motionClass()?.requestPermission
		? PermissionStatus.UNDETERMINED
		: isIOS()
			? PermissionStatus.DENIED
			: PermissionStatus.GRANTED;
	return response(status, true);
}

async function requestPermissions(): Promise<PermissionResponse> {
	const request = motionClass()?.requestPermission;
	if (!request) return response(PermissionStatus.GRANTED, false);
	const answer = await request.call(motionClass());
	return response(
		answer === "granted"
			? PermissionStatus.GRANTED
			: answer === "denied"
				? PermissionStatus.DENIED
				: PermissionStatus.UNDETERMINED,
		false,
	);
}

const listening = new Set<(event: DeviceMotionEvent) => void>();

/** `devicemotion` is the only event that browsers have for the motion of the device. */
function motionBackend<Measurement>(
	convert: (event: DeviceMotionEvent, interval: number) => Measurement | null,
	defaultIntervalMs: number,
): Backend<Measurement> {
	let intervalMs = defaultIntervalMs;
	return {
		isAvailable: async () => hasWindow() && typeof DeviceMotionEvent !== "undefined",
		listen(listener: Listener<Measurement>): Subscription {
			if (!hasWindow()) throw new Error("Cannot observe event: devicemotion.");
			let last = Number.NEGATIVE_INFINITY;
			const handler = (event: DeviceMotionEvent) => {
				if (event.timeStamp - last < intervalMs) return;
				const measurement = convert(event, intervalMs / 1000);
				if (!measurement) return;
				last = event.timeStamp;
				listener(measurement);
			};
			window.addEventListener("devicemotion", handler);
			listening.add(handler);
			let removed = false;
			return {
				remove() {
					if (removed) return;
					removed = true;
					listening.delete(handler);
					window.removeEventListener("devicemotion", handler);
				},
			};
		},
		setUpdateInterval(ms) {
			intervalMs = ms;
		},
		getPermissions,
		requestPermissions,
	};
}

/** Not in any browser: it is there, and says so. */
function unavailable<Measurement>(): Backend<Measurement> {
	return {
		isAvailable: async () => false,
		listen: () => ({ remove() {} }),
		setUpdateInterval() {},
	};
}

// The browser gives the acceleration in m/s² and the rotation in degrees per second. Android and
// iOS give g and radians per second, so the same code reads the same on every platform.
export const Accelerometer = new DeviceSensor<AccelerometerMeasurement>(
	motionBackend((event) => {
		const a = event.accelerationIncludingGravity;
		if (!a || a.x === null || a.y === null || a.z === null) return null;
		return {
			x: a.x / GRAVITY,
			y: a.y / GRAVITY,
			z: a.z / GRAVITY,
			timestamp: event.timeStamp / 1000,
		};
	}, 100),
);

export const Gyroscope = new DeviceSensor<GyroscopeMeasurement>(
	motionBackend((event) => {
		const r = event.rotationRate;
		if (!r || r.alpha === null || r.beta === null || r.gamma === null) return null;
		// Around z, x and y.
		return {
			x: r.beta * RADIANS,
			y: r.gamma * RADIANS,
			z: r.alpha * RADIANS,
			timestamp: event.timeStamp / 1000,
		};
	}, 100),
);

export const Barometer = new DeviceSensor<BarometerMeasurement>(unavailable());
export const LightSensor = new DeviceSensor<LightSensorMeasurement>(unavailable());
export const Magnetometer = new DeviceSensor<MagnetometerMeasurement>(unavailable());
export const MagnetometerUncalibrated = new DeviceSensor<MagnetometerUncalibratedMeasurement>(
	unavailable(),
);

const orientationOf = (): DeviceMotionOrientation => {
	const angle = (typeof screen !== "undefined" && screen.orientation?.angle) || 0;
	switch (angle) {
		case 90:
			return DeviceMotionOrientation.RightLandscape;
		case 180:
			return DeviceMotionOrientation.UpsideDown;
		case 270:
			return DeviceMotionOrientation.LeftLandscape;
		default:
			return DeviceMotionOrientation.Portrait;
	}
};

class DeviceMotionSensor extends DeviceSensor<DeviceMotionMeasurement> {
	Gravity: number = GRAVITY;
}

export const DeviceMotion = new DeviceMotionSensor(
	motionBackend((event, interval) => {
		const g = event.accelerationIncludingGravity;
		if (!g || g.x === null || g.y === null || g.z === null) return null;
		const timestamp = event.timeStamp / 1000;
		const a = event.acceleration;
		const r = event.rotationRate;
		return {
			acceleration:
				a && a.x !== null && a.y !== null && a.z !== null
					? { x: a.x, y: a.y, z: a.z, timestamp }
					: null,
			accelerationIncludingGravity: { x: g.x, y: g.y, z: g.z, timestamp },
			// The browser does not tell the angles in this event.
			rotation: { alpha: 0, beta: 0, gamma: 0, timestamp },
			rotationRate:
				r && r.alpha !== null && r.beta !== null && r.gamma !== null
					? { alpha: r.alpha, beta: r.beta, gamma: r.gamma, timestamp }
					: null,
			interval: event.interval ? event.interval / 1000 : interval,
			orientation: orientationOf(),
		};
	}, 16),
);

export type PedometerResult = { steps: number };
export type PedometerUpdateCallback = (result: PedometerResult) => void;

/** Browsers have no step counter. */
export const Pedometer = {
	watchStepCount(_callback: PedometerUpdateCallback): Subscription {
		return { remove() {} };
	},
	async isRecordingAvailableAsync(): Promise<boolean> {
		return false;
	},
	async subscribeRecordingAsync(): Promise<void> {},
	async unsubscribeRecordingAsync(): Promise<void> {},
	async getStepCountAsync(start: Date, end: Date): Promise<PedometerResult> {
		if (!(start <= end)) throw new Error("Pedometer: The start date must precede the end date.");
		throw new Error(
			"The method or property ExponentPedometer.getStepCountAsync is not available on web, are you sure you've linked all the native dependencies properly?",
		);
	},
	async isAvailableAsync(): Promise<boolean> {
		return false;
	},
	async getPermissionsAsync(): Promise<PermissionResponse> {
		return response(PermissionStatus.GRANTED, true);
	},
	async requestPermissionsAsync(): Promise<PermissionResponse> {
		return response(PermissionStatus.GRANTED, true);
	},
};

/** The permission to count the steps (`ACTIVITY_RECOGNITION` on Android). Read `granted` or `current` in a component, and call `request()`. */
export class PedometerPermission extends Permission {
	constructor() {
		super({ get: Pedometer.getPermissionsAsync, request: Pedometer.requestPermissionsAsync });
	}
}
