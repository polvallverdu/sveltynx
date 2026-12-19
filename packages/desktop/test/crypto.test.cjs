const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { test } = require("node:test");
const { registerNativeModules } = require("../native.cjs");

function bridge(t) {
	const window = new EventEmitter();
	let invoke;
	const lynxBridge = {
		handle(_name, handler) {
			invoke = handler;
		},
		removeHandler() {},
	};
	registerNativeModules({ lynxBridge }, window);
	t.after(() => window.emit("closed"));
	return (module, method, ...args) => invoke(undefined, { module, method, args });
}

test("WebCrypto carries digest and random bytes through the desktop reply envelope", async (t) => {
	const invoke = bridge(t);
	const digest = await invoke("WebCrypto", "digest", "SHA-256", { $bytes: "YWJj" });
	assert.deepEqual(digest, {
		bytes: true,
		value: { $bytes: "ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=" },
	});
	const random = await invoke("WebCrypto", "random", 32);
	assert.equal(random.bytes, true);
	assert.equal(Buffer.from(random.value.$bytes, "base64").length, 32);
	const invalid = await invoke("WebCrypto", "random", 65_537);
	assert.equal(invalid.error.code, "ERR_DESKTOP_MODULE");
});

test("desktop AES-GCM keeps binary input and an authentication failure intact", async (t) => {
	const invoke = bridge(t);
	const bytes = (buffer) => ({ $bytes: buffer.toString("base64") });
	const key = bytes(Buffer.alloc(16, 1));
	const nonce = bytes(Buffer.alloc(12, 2));
	const payload = bytes(Buffer.from([0, 2, 3, 255]));
	const aad = bytes(Buffer.from([7, 9]));
	const sealed = await invoke("Crypto", "seal", key, nonce, payload, 12, aad);
	assert.equal(sealed.bytes, true);
	assert.equal(Buffer.from(sealed.value.$bytes, "base64").length, 16);
	assert.deepEqual(await invoke("Crypto", "open", key, nonce, sealed.value, 12, aad), {
		bytes: true,
		value: payload,
	});
	const wrong = await invoke(
		"Crypto",
		"open",
		key,
		nonce,
		sealed.value,
		12,
		bytes(Buffer.from([8])),
	);
	assert.equal(wrong.error.code, "ERR_AES");
});
