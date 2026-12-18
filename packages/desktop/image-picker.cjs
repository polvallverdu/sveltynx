function failure(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function createImagePicker(controls, fileSystem, window) {
	let closed = false;
	let capturing = false;

	function answer(resolve, reject) {
		return (error, result) => {
			if (error) {
				reject(new Error(error));
				return;
			}
			const reply = JSON.parse(result);
			if (reply.error) reject(failure(reply.error.code, reply.error.message));
			else resolve(reply.value);
		};
	}

	function request(method, options = {}) {
		return new Promise((resolve, reject) => {
			controls.imagePicker(JSON.stringify({ method, ...options }), answer(resolve, reject));
		});
	}

	async function describe(uri, { mediaTypes, quality, base64, exif }) {
		const file = await fileSystem.readableFile(uri);
		return request("describe", { file, mediaTypes, quality, base64, exif });
	}

	function checkEditing(options) {
		if (options.allowsEditing) {
			throw failure("ERR_UNAVAILABLE", "The macOS picker does not crop media");
		}
	}

	async function openCamera(options) {
		checkEditing(options);
		if (closed) throw failure("ERR_NO_SCREEN", "The desktop window is closed");
		if (capturing) return null;
		capturing = true;
		try {
			const { folder, dispose } = await fileSystem.createCacheFolder("camera");
			let keep = false;
			try {
				if (closed) throw failure("ERR_NO_SCREEN", "The desktop window is closed");
				const uri = await new Promise((resolve, reject) => {
					controls.showCamera(
						window.getNativeWindowHandle(),
						JSON.stringify({ ...options, folder }),
						answer(resolve, reject),
					);
				});
				if (!uri) return null;
				const asset = await describe(uri, options);
				keep = true;
				return [asset];
			} finally {
				if (!keep) await dispose();
			}
		} finally {
			capturing = false;
		}
	}

	async function openLibrary(options) {
		checkEditing(options);
		const { mediaTypes, allowsMultipleSelection, selectionLimit, orderedSelection } = options;
		const picked = await fileSystem.pick({
			mimeTypes: mediaTypes.map((type) => (type === "videos" ? "video/*" : "image/*")),
			multipleFiles: allowsMultipleSelection ?? false,
			...(allowsMultipleSelection && { selectionLimit, orderedSelection }),
		});
		try {
			const assets = [];
			for (const uri of picked.files) assets.push(await describe(uri, options));
			return assets;
		} catch (error) {
			await picked.dispose();
			throw error;
		}
	}

	return {
		methods: new Map([
			["openLibrary", openLibrary],
			["openCamera", openCamera],
			["getCameraPermissions", () => request("getCameraPermissions")],
			["requestCameraPermissions", () => request("requestCameraPermissions")],
			["getLibraryPermissions", (writeOnly) => request("getLibraryPermissions", { writeOnly })],
			[
				"requestLibraryPermissions",
				(writeOnly) => request("requestLibraryPermissions", { writeOnly }),
			],
		]),
		close() {
			closed = true;
		},
	};
}

module.exports = { createImagePicker };
