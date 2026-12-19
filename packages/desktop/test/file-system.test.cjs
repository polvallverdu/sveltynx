const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { pathToFileURL } = require("node:url");
const { createFileSystem } = require("../file-system.cjs");

test("desktop file operations preserve binary data and enforce app folder boundaries", async (t) => {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "sveltynx-files-"));
	t.after(() => fs.rm(root, { recursive: true, force: true }));
	const bundle = path.join(root, "bundle", "main.lynx.bundle");
	await fs.mkdir(path.dirname(bundle));
	await fs.writeFile(bundle, "bundle");
	const outside = path.join(root, "outside.txt");
	await fs.writeFile(outside, "synthetic fixture");
	const { constants, methods } = createFileSystem(null, null, { bundle });
	const call = (method, ...args) => methods.get(method)(...args);
	const dir = new URL("test%20%231/", constants.folders.document);
	const original = new URL("a%25.bin", dir).href;
	const target = new URL("b.bin", constants.folders.cache).href;
	const moved = new URL("c.bin", dir).href;
	const contents = Buffer.from([44, 0, 255, 10, 18]);

	await call("createDirectory", dir.href, {});
	await call("createDirectory", dir.href, { idempotent: true });
	await call("createFile", original, {});
	await call("write", original, { $bytes: contents.toString("base64") }, "utf8", false);
	assert.deepEqual(await call("read", original, "bytes"), contents);
	assert.equal(await call("read", original, "base64", 1, 2), "AP8=");
	assert.equal(await call("read", original, "utf8", 1, 0), "");
	assert.equal((await call("stat", dir.href, true)).size, 5);
	assert.deepEqual(await call("list", dir.href), [{ name: "a%.bin", isDirectory: false }]);

	await call("write", target, "prior", "utf8", false);
	await assert.rejects(call("copy", original, target, false), {
		nativeCode: "ERR_DESTINATION_ALREADY_EXISTS",
	});
	assert.equal(await call("read", target, "utf8"), "prior");
	await call("copy", original, target, true);
	await call("move", target, moved, true);
	assert.equal((await call("stat", target)).exists, false);
	assert.deepEqual(await call("read", moved, "bytes"), contents);

	assert.equal(await call("read", "asset:///main.lynx.bundle", "utf8"), "bundle");
	await assert.rejects(call("delete", pathToFileURL(bundle).href), {
		nativeCode: "ERR_UNAVAILABLE",
	});
	await assert.rejects(call("read", pathToFileURL(outside).href, "utf8"), {
		nativeCode: "ERR_UNAVAILABLE",
	});
	const alias = new URL("alias.txt", dir);
	await fs.symlink(outside, alias, "file");
	await assert.rejects(call("read", alias.href, "utf8"), { nativeCode: "ERR_UNAVAILABLE" });
	await assert.rejects(call("write", alias.href, "changed", "utf8", false), {
		nativeCode: "ERR_UNAVAILABLE",
	});
	assert.equal(await fs.readFile(outside, "utf8"), "synthetic fixture");
	assert.equal((await call("space")).total > 0, true);
	await call("delete", dir.href);
	assert.equal((await call("stat", original)).exists, false);
});

test("the desktop picker imports a separate copy of every selected file", async (t) => {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), "sveltynx-pick-"));
	t.after(() => fs.rm(root, { recursive: true, force: true }));
	const first = path.join(root, "a", "example.txt");
	const second = path.join(root, "b", "example.txt");
	for (const [file, contents] of [
		[first, "one"],
		[second, "two"],
	]) {
		await fs.mkdir(path.dirname(file));
		await fs.writeFile(file, contents);
	}
	const controls = {
		pickFiles(handle, payload, callback) {
			assert.equal(handle, 1);
			assert.equal(JSON.parse(payload).multipleFiles, true);
			callback(null, JSON.stringify({ paths: [first, second] }));
		},
	};
	const { constants, methods } = createFileSystem({ getNativeWindowHandle: () => 1 }, controls, {
		bundle: path.join(root, "bundle", "main.lynx.bundle"),
	});
	const uris = await methods.get("pick")({ multipleFiles: true });
	assert.equal(uris.length, 2);
	assert.equal(
		uris.every((uri) => uri.startsWith(constants.folders.cache)),
		true,
	);
	assert.equal(
		uris.every((uri) => uri.endsWith("/example.txt")),
		true,
	);
	assert.deepEqual(await Promise.all(uris.map((uri) => fs.readFile(new URL(uri), "utf8"))), [
		"one",
		"two",
	]);
});
