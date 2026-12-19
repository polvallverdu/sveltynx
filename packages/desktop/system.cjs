function createDevice(controls) {
	const info = JSON.parse(controls.readDevice());
	return {
		constants: { info },
		methods: new Map([
			["getDeviceType", () => info.deviceType],
			["getUptime", () => controls.readUptime()],
			["getMaxMemory", () => controls.readMemoryLimit()],
			["isRooted", () => process.geteuid() === 0],
		]),
		close() {},
	};
}

function createBattery(controls, notify) {
	const fields = new Map([
		["levelChange", "batteryLevel"],
		["stateChange", "batteryState"],
		["powerModeChange", "lowPowerMode"],
	]);
	const observed = new Set();
	const read = () => JSON.parse(controls.readBattery());
	let previous;
	let timer;

	function close() {
		observed.clear();
		clearInterval(timer);
		timer = undefined;
	}

	function refresh() {
		try {
			const current = read();
			for (const event of observed) {
				const field = fields.get(event);
				if (current[field] !== previous[field]) {
					notify(`Battery.${event}`, { [field]: current[field] });
				}
			}
			previous = current;
		} catch (error) {
			console.error("Could not refresh macOS power state", error);
		}
	}

	function observe(event, enabled) {
		if (!fields.has(event)) throw new Error("Unsupported battery event");
		if (enabled) {
			if (!timer) {
				previous = read();
				timer = setInterval(refresh, 1000);
				timer.unref();
			}
			observed.add(event);
		} else {
			observed.delete(event);
			if (!observed.size) close();
		}
	}

	return {
		methods: new Map([
			["getBatteryLevel", () => read().batteryLevel],
			["getBatteryState", () => read().batteryState],
			["isLowPowerModeEnabled", () => read().lowPowerMode],
			["isBatteryOptimizationEnabled", () => false],
			["$observe", observe],
		]),
		close,
	};
}

module.exports = { createBattery, createDevice };
