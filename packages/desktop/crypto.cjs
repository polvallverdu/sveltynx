const {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
	webcrypto,
} = require("node:crypto");

function inputBytes(input) {
	if (typeof input?.$bytes !== "string") throw new TypeError("Expected bytes");
	return Buffer.from(input.$bytes, "base64");
}

function createWebCrypto() {
	return {
		methods: new Map([
			[
				"random",
				(size) => {
					if (!Number.isInteger(size) || size < 0 || size > 65_536) {
						throw new RangeError("WebCrypto random needs between 0 and 65,536 bytes");
					}
					return randomBytes(size);
				},
			],
			[
				"digest",
				async (algorithm, input) =>
					Buffer.from(await webcrypto.subtle.digest(algorithm, inputBytes(input))),
			],
		]),
		close() {},
	};
}

function createCrypto(controls) {
	function hash(algorithm, input) {
		if (algorithm === "MD2" || algorithm === "MD4") {
			if (!controls?.legacyDigest) throw new Error(`${algorithm} is unavailable on this host`);
			return Buffer.from(controls.legacyDigest(algorithm, input), "base64");
		}
		return createHash(algorithm.replace("-", "")).update(input).digest();
	}

	function aes(decrypt, key, nonce, content, tagLength, additionalData) {
		try {
			if (![4, 8, 12, 13, 14, 15, 16].includes(tagLength)) throw new RangeError("Invalid tag size");
			const secret = inputBytes(key);
			const iv = inputBytes(nonce);
			const bytes = inputBytes(content);
			const algorithm = `aes-${secret.length * 8}-gcm`;
			const options = { authTagLength: tagLength };
			const cipher = decrypt
				? createDecipheriv(algorithm, secret, iv, options)
				: createCipheriv(algorithm, secret, iv, options);
			if (additionalData != null) cipher.setAAD(inputBytes(additionalData));
			if (decrypt) {
				if (bytes.length < tagLength) throw new RangeError("Missing authentication tag");
				cipher.setAuthTag(bytes.subarray(-tagLength));
				return Buffer.concat([cipher.update(bytes.subarray(0, -tagLength)), cipher.final()]);
			}
			return Buffer.concat([cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
		} catch {
			const error = new Error(
				decrypt ? "Could not authenticate AES-GCM data" : "Could not encrypt with AES-GCM",
			);
			error.nativeCode = "ERR_AES";
			throw error;
		}
	}

	return {
		methods: new Map([
			["digest", (algorithm, value) => hash(algorithm, inputBytes(value))],
			[
				"digestString",
				(algorithm, value, encoding) => {
					const text = Array.isArray(value?.$text) ? value.$text.join("\0") : value;
					return hash(algorithm, Buffer.from(text, "utf8")).toString(encoding);
				},
			],
			["seal", (...args) => aes(false, ...args)],
			["open", (...args) => aes(true, ...args)],
		]),
		close() {},
	};
}

module.exports = { createCrypto, createWebCrypto };
