const SENSORS = new Set([
	"accelerometer",
	"barometer",
	"deviceMotion",
	"gyroscope",
	"light",
	"magnetometer",
	"magnetometerUncalibrated",
	"pedometer",
]);

const fail = (code, message) => Object.assign(new Error(message), { nativeCode: code });

const known = (name) => {
	if (!SENSORS.has(name)) throw fail("ERR_INVALID_ARGUMENT", `Unknown sensor ${name}`);
	return name;
};

/**
 * Macs have none of the phone's motion, pressure, light or step sensors that apps can read. Every
 * sensor is unavailable, and listening to one delivers nothing, as on an iPhone without it.
 */
function createSensors() {
	const denied = { status: "denied", granted: false, expires: "never", canAskAgain: false };
	return {
		methods: new Map([
			["isAvailable", (name) => (known(name), false)],
			["setUpdateInterval", (name) => (known(name), null)],
			["isRecordingAvailable", () => false],
			["subscribeRecording", () => null],
			["unsubscribeRecording", () => null],
			[
				"getStepCount",
				() => {
					throw fail("ERR_UNAVAILABLE", "Step counting is unavailable");
				},
			],
			["getPedometerPermissions", () => denied],
			["requestPedometerPermissions", () => denied],
			["$observe", (name) => (known(name), null)],
		]),
		close() {},
	};
}

module.exports = { createSensors, SENSORS };
