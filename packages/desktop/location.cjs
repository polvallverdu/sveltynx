const { bindWindowRequest } = require("./window-module.cjs");

function createLocation(window, controls, notify) {
	const request = bindWindowRequest(window, controls.locationRequest.bind(controls));
	let closed = false;
	controls.locationEvents((error, result) => {
		if (closed || error) return;
		const { name, data } = JSON.parse(result);
		notify(`Location.${name}`, data);
	});
	const names = [
		"getPermissions",
		"requestPermissions",
		"getBackgroundPermissions",
		"requestBackgroundPermissions",
		"getMotionPermissions",
		"requestMotionPermissions",
		"status",
		"current",
		"lastKnown",
		"watch",
		"unwatch",
		"geocode",
		"reverseGeocode",
	];
	const methods = new Map(names.map((method) => [method, (...args) => request({ method, args })]));
	methods.set("$observe", () => undefined);
	return {
		methods,
		close() {
			closed = true;
			controls.locationEvents(null);
		},
	};
}

module.exports = { createLocation };
