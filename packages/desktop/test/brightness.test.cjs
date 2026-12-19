const assert = require("node:assert/strict");
const test = require("node:test");
const { createBrightness } = require("../brightness.cjs");

test("window brightness serializes overlapping updates and survives rejected requests", async () => {
	let value = 1;
	const seen = [];
	const completed = [];
	const window = { getNativeWindowHandle: () => ({}) };
	const controls = {
		windowBrightness(_handle, encoded, reply) {
			const { brightness } = JSON.parse(encoded);
			setTimeout(
				() => {
					if (brightness === undefined) {
						reply(null, JSON.stringify({ value }));
					} else if (brightness < 0) {
						reply(
							null,
							JSON.stringify({ error: { code: "ERR_INVALID_ARGUMENT", message: "Invalid" } }),
						);
					} else {
						const changed = value !== brightness;
						value = brightness;
						completed.push(value);
						reply(null, JSON.stringify({ value: { changed, brightness } }));
					}
				},
				brightness === 0.25 ? 24 : 0,
			);
		},
	};
	const port = createBrightness(window, controls, (event, data) =>
		seen.push([event, data.brightness]),
	);
	const call = (method, ...args) => port.methods.get(method)(...args);
	call("$observe", "change", true);
	const first = call("setBrightness", 0.25);
	const second = call("setBrightness", 0.75);
	const read = call("getBrightness");
	await Promise.all([first, second]);
	assert.equal(await read, 0.75);
	assert.deepEqual(completed, [0.25, 0.75]);
	assert.deepEqual(seen, [
		["Brightness.change", 0.25],
		["Brightness.change", 0.75],
	]);
	await assert.rejects(call("setBrightness", -1), { nativeCode: "ERR_INVALID_ARGUMENT" });
	port.close();
	await call("setBrightness", 1);
	assert.equal(await call("getBrightness"), 1);
	assert.equal(seen.length, 2);
});
