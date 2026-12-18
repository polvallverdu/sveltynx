function createLocalAuthentication(window, controls) {
	let closed = false;

	function call(method, options = {}) {
		if (closed) return Promise.reject(new Error("The desktop window is closed"));
		return new Promise((resolve, reject) => {
			controls.localAuthentication(
				window.getNativeWindowHandle(),
				JSON.stringify({ method, ...options }),
				(error, result) => {
					if (error) reject(new Error(error));
					else resolve(JSON.parse(result));
				},
			);
		});
	}

	return {
		methods: new Map([
			["hasHardware", async () => (await call("status")).hasHardware],
			["types", async () => (await call("status")).types],
			["isEnrolled", async () => (await call("status")).isEnrolled],
			["level", async () => (await call("status")).level],
			[
				"authenticate",
				({ promptMessage, cancelLabel, fallbackLabel, disableDeviceFallback } = {}) =>
					call("authenticate", {
						promptMessage,
						cancelLabel,
						fallbackLabel,
						disableDeviceFallback,
					}),
			],
		]),
		close() {
			closed = true;
		},
	};
}

module.exports = { createLocalAuthentication };
