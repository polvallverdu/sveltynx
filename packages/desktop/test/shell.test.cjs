const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { registerShell } = require("../shell.cjs");

test("desktop shell restores app state and opens only external URL protocols", async (t) => {
	const root = mkdtempSync(join(tmpdir(), "sveltynx-shell-"));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const stateFile = join(root, "state.json");
	const handlers = new Map();
	const opened = [];
	const lynx = {
		shell: { openExternal: (address) => opened.push(address) },
		lynxBridge: {
			handle: (channel, callback) => handlers.set(channel, callback),
			removeHandler: (channel) => handlers.delete(channel),
		},
	};
	const run = (method, ...args) => handlers.get("sveltynx:host")(null, { method, args });
	const window = new EventEmitter();
	let windowProps;
	window.setGlobalProps = (value) => {
		windowProps = { ...value };
	};

	const initial = {};
	registerShell(lynx, window, initial, { stateFile });
	await run("setItem", "__proto__", "fixture");
	await run("setColorScheme", "dark");
	await run("keepHistory", '["/components"]');
	assert.equal(windowProps.colorScheme, "dark");
	assert.equal(await run("openUrl", "file:///tmp/fixture"), false);
	assert.equal(await run("openUrl", "https://example.invalid/"), true);
	assert.deepEqual(opened, ["https://example.invalid/"]);
	window.emit("closed");
	assert.equal(handlers.size, 0);

	const restored = {};
	registerShell(lynx, window, restored, { stateFile });
	assert.equal(Object.getOwnPropertyDescriptor(restored.storage, "__proto__")?.value, "fixture");
	assert.equal(restored.history, '["/components"]');
	assert.equal(restored.colorSchemeChoice, "dark");
	window.emit("closed");
});
