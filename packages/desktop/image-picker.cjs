function failure(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function createImagePicker(controls, fileSystem, window) {
	let closed = false;
	let picking = false;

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

	async function editAndDescribe(uri, options) {
		if (!options.allowsEditing) return describe(uri, options);
		if (!controls.editMedia) {
			throw failure("ERR_UNAVAILABLE", "This desktop host does not edit media");
		}
		const file = await fileSystem.readableFile(uri);
		if (closed) return null;
		const cropped = await new Promise((resolve, reject) => {
			controls.editMedia(
				window.getNativeWindowHandle(),
				JSON.stringify({
					file,
					quality: options.quality,
					videoQuality: options.videoQuality,
					videos: options.mediaTypes.includes("videos"),
				}),
				answer(resolve, reject),
			);
		});
		return cropped ? describe(cropped, { ...options, quality: 1 }) : null;
	}

	async function openCamera(options) {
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
			const asset = await editAndDescribe(uri, options);
			keep = Boolean(asset);
			return asset ? [asset] : null;
		} finally {
			if (!keep) await dispose();
		}
	}

	async function openLibrary(options) {
		const { mediaTypes, allowsMultipleSelection, selectionLimit, orderedSelection } = options;
		const picked = await fileSystem.pick({
			mimeTypes: mediaTypes.map((type) => (type === "videos" ? "video/*" : "image/*")),
			multipleFiles: allowsMultipleSelection ?? false,
			...(allowsMultipleSelection && { selectionLimit, orderedSelection }),
		});
		let keep = false;
		try {
			const assets = [];
			for (const uri of picked.files) {
				const asset = await editAndDescribe(uri, options);
				if (!asset) return null;
				assets.push(asset);
			}
			keep = assets.length > 0;
			return assets;
		} finally {
			if (!keep) await picked.dispose();
		}
	}

	function picker(open) {
		return async (options) => {
			if (closed) throw failure("ERR_NO_SCREEN", "The desktop window is closed");
			if (picking) return null;
			picking = true;
			try {
				return await open(options);
			} finally {
				picking = false;
			}
		};
	}

	return {
		methods: new Map([
			["openLibrary", picker(openLibrary)],
			["openCamera", picker(openCamera)],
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
