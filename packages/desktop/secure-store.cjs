function textValue(value) {
	return Array.isArray(value?.$text) ? value.$text.join("\0") : value;
}

function createSecureStore(controls, app) {
	function call(method, key, options, value) {
		const decoded = Object.fromEntries(
			Object.entries(options ?? {}).map(([name, option]) => [name, textValue(option)]),
		);
		return new Promise((resolve, reject) => {
			controls.keychainRequest(
				JSON.stringify({ app, method, key, options: decoded, value: textValue(value) }),
				(error, result) => {
					if (error) {
						reject(new Error(error));
						return;
					}
					const answer = JSON.parse(result);
					if (answer.error) {
						reject(
							Object.assign(new Error(answer.error.message), { nativeCode: answer.error.code }),
						);
					} else {
						resolve(answer.value);
					}
				},
			);
		});
	}

	return {
		constants: { canUseBiometrics: controls.keychainBiometrics() },
		methods: new Map([
			["get", (key, options) => call("get", key, options)],
			["set", (key, value, options) => call("set", key, options, value)],
			["delete", (key, options) => call("delete", key, options)],
		]),
		close() {},
	};
}

module.exports = { createSecureStore };
