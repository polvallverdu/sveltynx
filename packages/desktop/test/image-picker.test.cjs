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
