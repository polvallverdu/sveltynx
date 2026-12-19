function createSharing(window, controls, fileSystem) {
	let closed = false;
	let sharing = false;

	async function share(options) {
		if (closed) throw new Error("The desktop window is closed");
		if (sharing) {
			throw Object.assign(new Error("The share picker is already open"), {
				nativeCode: "ERR_SHARING_IN_PROGRESS",
			});
		}
		sharing = true;
		try {
			const request = Object.fromEntries(
				Object.entries(options).map(([name, value]) => [
					name,
					Array.isArray(value?.$text) ? value.$text.join("\0") : value,
				]),
			);
			if (request.file != null) {
				request.file = await fileSystem.readableFile(request.file);
				if (closed) throw new Error("The desktop window is closed");
			}
			return await new Promise((resolve, reject) => {
				controls.showSharing(
					window.getNativeWindowHandle(),
					JSON.stringify(request),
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
							resolve(answer);
						}
					},
				);
			});
		} finally {
			sharing = false;
		}
	}

	return {
		constants: { sharedPayloads: [], clearSharedPayloads: null },
		methods: new Map([
			[
				"share",
				async (options) => {
					await share(options);
				},
			],
			["shareText", share],
			["resolvedSharedPayloads", () => []],
			["$observe", () => undefined],
		]),
		close() {
			closed = true;
		},
	};
}

module.exports = { createSharing };
