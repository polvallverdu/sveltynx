const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createSharing } = require("../sharing.cjs");

test("desktop sharing passes only an authorized file to the native menu", async () => {
	let received;
	let finish;
	const fileSystem = {
		readableFile(uri) {
			assert.equal(uri, "file:///app/cache/fixture.bin");
			return "/app/cache/fixture.bin";
		},
	};
	const controls = {
		showSharing(handle, payload, callback) {
			assert.equal(handle, "test-window");
			received = JSON.parse(payload);
			finish = callback;
		},
	};
	const sharing = createSharing(
		{ getNativeWindowHandle: () => "test-window" },
		controls,
		fileSystem,
	);
	const share = sharing.methods.get("shareText");
	const pending = share({
		file: "file:///app/cache/fixture.bin",
		mimeType: "text/plain",
		message: { $text: ["foo", "bar"] },
		anchor: { x: 12, y: 7 },
	});
	await assert.rejects(share({ message: "another fixture" }), {
		nativeCode: "ERR_SHARING_IN_PROGRESS",
	});
	assert.deepEqual(received, {
		file: "/app/cache/fixture.bin",
		mimeType: "text/plain",
		message: "foo\0bar",
		anchor: { x: 12, y: 7 },
	});
	finish(null, JSON.stringify({ done: false, activityType: null }));
	assert.deepEqual(await pending, { done: false, activityType: null });

	const next = share({ message: "retry" });
	finish(null, JSON.stringify({ error: { code: "ERR_SHARING", message: "Could not share" } }));
	await assert.rejects(next, { nativeCode: "ERR_SHARING" });
	sharing.close();
	await assert.rejects(share({ message: "closed" }), /window is closed/);
});
