const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createImagePicker } = require("../image-picker.cjs");

test("a failed media import discards every copy from the picker session", async () => {
	let discarded = 0;
	let described = 0;
	const files = {
		async pick(options) {
			assert.deepEqual(options, {
				mimeTypes: ["image/*", "video/*"],
				multipleFiles: true,
				orderedSelection: true,
				selectionLimit: 2,
			});
			return {
				files: ["file:///cache/fixture.png", "file:///cache/broken.mp4"],
				async dispose() {
					discarded++;
				},
			};
		},
		async readableFile(uri) {
			return new URL(uri).pathname;
		},
	};
	const controls = {
		imagePicker(payload, callback) {
			const request = JSON.parse(payload);
			assert.equal(request.method, "describe");
			assert.equal(request.base64, true);
			described++;
			const answer =
				request.file === "/cache/fixture.png"
					? { value: { type: "image" } }
					: { error: { code: "ERR_FAILED_TO_READ", message: "Invalid fixture" } };
			callback(null, JSON.stringify(answer));
		},
	};
	const picker = createImagePicker(controls, files);
	await assert.rejects(
		picker.methods.get("openLibrary")({
			mediaTypes: ["images", "videos"],
			allowsMultipleSelection: true,
			selectionLimit: 2,
			orderedSelection: true,
			quality: 1,
			base64: true,
		}),
		{ nativeCode: "ERR_FAILED_TO_READ" },
	);
	assert.equal(described, 2);
	assert.equal(discarded, 1);
});

test("camera requests keep the captured file and discard canceled sessions", async () => {
	const discarded = [];
	let allocated = 0;
	let finish;
	const files = {
		async createCacheFolder(prefix) {
			assert.equal(prefix, "camera");
			const folder = `/cache/fixture-${++allocated}`;
			return {
				folder,
				async dispose() {
					discarded.push(folder);
				},
			};
		},
		async readableFile(uri) {
			return new URL(uri).pathname;
		},
	};
	const controls = {
		showCamera(handle, payload, callback) {
			assert.equal(handle, "test-window");
			const { folder, mediaTypes } = JSON.parse(payload);
			assert.equal(folder, `/cache/fixture-${allocated}`);
			assert.deepEqual(mediaTypes, ["images"]);
			finish = callback;
		},
		imagePicker(payload, callback) {
			assert.equal(JSON.parse(payload).file, "/cache/fixture-2/Photo.jpg");
			callback(null, JSON.stringify({ value: { type: "image" } }));
		},
	};
	const picker = createImagePicker(controls, files, { getNativeWindowHandle: () => "test-window" });
	const capture = () => picker.methods.get("openCamera")({ mediaTypes: ["images"] });
	const canceled = capture();
	assert.equal(await capture(), null);
	finish(null, JSON.stringify({ value: null }));
	assert.equal(await canceled, null);
	assert.deepEqual(discarded, ["/cache/fixture-1"]);

	const photo = capture();
	await Promise.resolve();
	finish(null, JSON.stringify({ value: "file:///cache/fixture-2/Photo.jpg" }));
	assert.deepEqual(await photo, [{ type: "image" }]);
	assert.deepEqual(discarded, ["/cache/fixture-1"]);
});
