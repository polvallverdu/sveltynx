const fs = require("node:fs/promises");

function fail(code, message) {
	return Object.assign(new Error(message), { nativeCode: code });
}

function createCamera(controls, fileSystem, config) {
	function invoke(call, ...args) {
		return new Promise((resolve, reject) => {
			call(...args, (error, value) => {
				if (error) {
					reject(new Error(error));
					return;
				}
				const result = JSON.parse(value);
				if (result.error) reject(fail(result.error.code, result.error.message));
				else resolve(result.value);
			});
		});
	}

	async function image(address) {
		if (/^(asset|file):/.test(address)) {
			return fs.readFile(await fileSystem.readableFile(address));
		}
		const url = new URL(address, config.server);
		if (!["http:", "https:", "data:"].includes(url.protocol)) {
			throw new Error("Expected a local image, a data URL or an HTTP URL");
		}
		const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
		if (!response.ok) throw new Error(`The server returned ${response.status}`);
		return Buffer.from(await response.arrayBuffer());
	}

	async function scan(address, types) {
		if (config.scanner === false) {
			throw fail("ERR_NO_SCANNER", "Barcode scanning is disabled in media.scanner");
		}
		if (!Array.isArray(types)) throw fail("ERR_INVALID_ARGUMENT", "Expected barcode types");
		if (!types.length) return [];
		let bytes;
		try {
			bytes = await image(address);
		} catch (error) {
			throw fail("ERR_PICTURE", error.message);
		}
		return invoke(controls.scanBarcodes, bytes, JSON.stringify({ types }));
	}

	const permission = (method) => () => invoke(controls.imagePicker, JSON.stringify({ method }));
	return {
		methods: new Map([
			["scanFromURL", scan],
			["getPermissions", permission("getCameraPermissions")],
			["requestPermissions", permission("requestCameraPermissions")],
			["getMicrophonePermissions", permission("getMicrophonePermissions")],
			["requestMicrophonePermissions", permission("requestMicrophonePermissions")],
		]),
		close() {},
	};
}

module.exports = { createCamera };
