function failure(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function createImagePicker(controls, fileSystem) {
	function request(method, options = {}) {
		return new Promise((resolve, reject) => {
			controls.imagePicker(JSON.stringify({ method, ...options }), (error, result) => {
				if (error) {
					reject(new Error(error));
					return;
				}
				const answer = JSON.parse(result);
				if (answer.error) reject(failure(answer.error.code, answer.error.message));
				else resolve(answer.value);
			});
		});
	}

	async function openLibrary(options) {
		if (options.allowsEditing) {
			throw failure("ERR_UNAVAILABLE", "The macOS picker does not crop media");
		}
		const {
			mediaTypes,
			allowsMultipleSelection,
			selectionLimit,
			orderedSelection,
			quality,
			base64,
			exif,
		} = options;
		const picked = await fileSystem.pick({
			mimeTypes: mediaTypes.map((type) => (type === "videos" ? "video/*" : "image/*")),
			multipleFiles: allowsMultipleSelection ?? false,
			...(allowsMultipleSelection && { selectionLimit, orderedSelection }),
		});
		try {
			const assets = [];
			for (const uri of picked.files) {
				const file = await fileSystem.readableFile(uri);
				assets.push(
					await request("describe", {
						file,
						mediaTypes,
						quality,
						base64,
						exif,
					}),
				);
			}
			return assets;
		} catch (error) {
			await picked.dispose();
			throw error;
		}
	}

	return {
		methods: new Map([
			["openLibrary", openLibrary],
			["getCameraPermissions", () => request("getCameraPermissions")],
			["requestCameraPermissions", () => request("requestCameraPermissions")],
			["getLibraryPermissions", (writeOnly) => request("getLibraryPermissions", { writeOnly })],
			[
				"requestLibraryPermissions",
				(writeOnly) => request("requestLibraryPermissions", { writeOnly }),
			],
		]),
		close() {},
	};
}

module.exports = { createImagePicker };
