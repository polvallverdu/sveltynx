const { bindWindowRequest } = require("./window-module.cjs");

function createMailComposer(window, controls, fileSystem) {
	const request = bindWindowRequest(window, controls.mailRequest.bind(controls));
	let closed = false;
	return {
		constants: { getClients: JSON.parse(controls.mailClients()) },
		methods: new Map([
			["isAvailable", () => request({ method: "isAvailable" })],
			[
				"composeAsync",
				async (options) => {
					if (options.attachments && !Array.isArray(options.attachments)) {
						throw Object.assign(new Error("Expected a list of attachments"), {
							nativeCode: "ERR_INVALID_ARGUMENT",
						});
					}
					const attachments = await Promise.all(
						(options.attachments ?? []).map(async (uri) => {
							try {
								return await fileSystem.readableFile(uri);
							} catch (error) {
								if (error.nativeCode === "ERR_UNAVAILABLE") {
									throw Object.assign(new Error(error.message, { cause: error }), {
										nativeCode: "ERR_FILE_PERMISSION",
									});
								}
								throw error;
							}
						}),
					);
					if (closed) {
						throw Object.assign(new Error("The app window is closed"), {
							nativeCode: "ERR_MAIL_UNAVAILABLE",
						});
					}
					return request({ method: "composeAsync", options: { ...options, attachments } });
				},
			],
		]),
		close() {
			closed = true;
		},
	};
}

module.exports = { createMailComposer };
