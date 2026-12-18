const { bindWindowRequest } = require("./window-module.cjs");

function createBrightness(window, controls, notify) {
	const request = bindWindowRequest(window, controls.windowBrightness.bind(controls));
	let observed = false;
	let pending = Promise.resolve();
	const permission = { granted: true, canAskAgain: true, status: "granted", expires: "never" };
	function systemUnavailable() {
		throw Object.assign(new Error("Display brightness is unavailable through the macOS host"), {
			nativeCode: "ERR_UNAVAILABLE",
		});
	}

	function setBrightness(value) {
		const update = pending.then(async () => {
			const { changed, brightness } = await request({ brightness: value });
			if (changed && observed) notify("Brightness.change", { brightness });
		});
		pending = update.catch(() => {});
		return update;
	}

	return {
		methods: new Map([
			["getBrightness", () => pending.then(() => request({}))],
			["setBrightness", setBrightness],
			["getPermissions", () => permission],
			["requestPermissions", () => permission],
			["getSystemBrightness", systemUnavailable],
			["setSystemBrightness", systemUnavailable],
			[
				"$observe",
				(event, enabled) => {
					if (event === "change") observed = enabled;
				},
			],
		]),
		close() {
			observed = false;
		},
	};
}

module.exports = { createBrightness };
