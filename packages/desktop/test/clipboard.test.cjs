const assert = require("node:assert/strict");
const { setTimeout: delay } = require("node:timers/promises");
const { test } = require("node:test");
const { createClipboard } = require("../clipboard.cjs");

test("clipboard observers track change count even if the formats stay the same", async (t) => {
	let changes = 0;
	let text = "";
	const delivered = [];
	const clipboard = {
		availableFormats: () => ["text/plain"],
		readText: () => text,
		writeText(value) {
			text = value;
			changes++;
		},
	};
	const module = createClipboard(
		{ clipboard },
		{ clipboardChangeCount: () => changes },
		(name, data) => delivered.push({ name, data }),
	);
	t.after(module.close);
	module.methods.get("$observe")("change", true);
	module.methods.get("setString")("first sample", "plainText");
	await delay(300);
	module.methods.get("setString")("second sample", "plainText");
	await delay(300);
	assert.equal(module.methods.get("getString")("plainText"), "second sample");
	assert.deepEqual(
		delivered,
		Array.from({ length: 2 }, () => ({
			name: "Clipboard.change",
			data: { contentTypes: ["plain-text"] },
		})),
	);
	module.methods.get("$observe")("change", false);
	module.methods.get("setString")("after unsubscribe", "plainText");
	await delay(300);
	assert.equal(delivered.length, 2);
});
