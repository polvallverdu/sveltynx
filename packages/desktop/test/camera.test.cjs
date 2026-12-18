const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createCamera } = require("../camera.cjs");

test("camera scanning respects disabled configuration and passes decoded image bytes", async () => {
	const input = "data:image/png;base64,AP8=";
	const disabled = createCamera({}, {}, { scanner: false });
	await assert.rejects(disabled.methods.get("scanFromURL")(input, ["qr"]), {
		nativeCode: "ERR_NO_SCANNER",
	});

	let scans = 0;
	const controls = {
		scanBarcodes(bytes, options, callback) {
			scans++;
			assert.deepEqual(bytes, Buffer.from([0, 255]));
			assert.deepEqual(JSON.parse(options), { types: ["qr"] });
			callback(null, JSON.stringify({ value: [{ type: "qr", data: "fixture" }] }));
		},
		imagePicker(options, callback) {
			assert.deepEqual(JSON.parse(options), { method: "getMicrophonePermissions" });
			callback(null, JSON.stringify({ value: { granted: false } }));
		},
	};
	const camera = createCamera(controls, {}, {});
	assert.deepEqual(await camera.methods.get("getMicrophonePermissions")(), { granted: false });
	assert.deepEqual(await camera.methods.get("scanFromURL")(input, []), []);
	assert.deepEqual(await camera.methods.get("scanFromURL")(input, ["qr"]), [
		{ type: "qr", data: "fixture" },
	]);
	assert.equal(scans, 1);
});
