const { bindWindowRequest } = require("./window-module.cjs");

function createSpeech(window, controls, notify) {
	const request = bindWindowRequest(window, controls.speechRequest.bind(controls));
	let closed = false;
	controls.speechEvents((error, result) => {
		if (!closed && !error) notify("Speech.event", JSON.parse(result));
	});
	const methods = new Map(
		["speak", "getVoices", "isSpeaking", "pause", "resume", "stop"].map((method) => [
			method,
			(...args) => {
				if (method === "speak" && Array.isArray(args[1]?.$text)) args[1] = args[1].$text.join("\0");
				return request({ method, args });
			},
		]),
	);
	methods.set("$observe", () => undefined);
	return {
		methods,
		close() {
			closed = true;
			controls.speechEvents(null);
		},
	};
}

module.exports = { createSpeech };
