const { bindWindowRequest } = require("./window-module.cjs");

/** Sign in with Apple through AuthenticationServices, for apps signed with its entitlement. */
function createAppleAuthentication(window, controls, notify) {
	const request = bindWindowRequest(window, controls.appleAuthenticationRequest.bind(controls));
	let closed = false;
	let observing = false;
	const call = (method, ...args) =>
		closed
			? Promise.reject(new Error("The desktop window is closed"))
			: request({ method, args });

	function observe(event, enabled) {
		if (event !== "revoked") throw new Error("Unsupported Apple authentication event");
		if (enabled === observing) return;
		observing = enabled;
		controls.appleAuthenticationEvents(
			enabled
				? (error) => {
						if (!closed && !error) notify("AppleAuthentication.revoked", null);
					}
				: null,
		);
	}

	return {
		methods: new Map([
			["isAvailable", () => call("isAvailable")],
			["request", (options = {}) => call("request", options)],
			["credentialState", (user) => call("credentialState", user)],
			["$observe", observe],
		]),
		close() {
			if (observing) controls.appleAuthenticationEvents(null);
			observing = false;
			closed = true;
		},
	};
}

module.exports = { createAppleAuthentication };
