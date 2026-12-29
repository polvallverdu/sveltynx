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

test("desktop shell follows appearance changes and keeps the explicit window theme", async (t) => {
	const folder = mkdtempSync(join(tmpdir(), "sveltynx-appearance-"));
	t.after(() => rmSync(folder, { recursive: true, force: true }));
	const window = new EventEmitter();
	const handle = {};
	window.getNativeWindowHandle = () => handle;
	const updates = [];
	window.setGlobalProps = (props) => updates.push({ ...props });

	let run;
	const lynx = {
		lynxBridge: {
			handle: (_channel, callback) => {
				run = callback;
			},
			removeHandler() {},
		},
	};
	let listener;
	const applied = [];
	let appearance = { colorScheme: "light", scrollbarAutoHide: true };
	const controls = {
		readAppearance: () => appearance,
		observeAppearance: (callback) => {
			listener = callback;
		},
		setWindowAppearance: (windowHandle, choice) => {
			assert.equal(windowHandle, handle);
			applied.push(choice);
		},
	};

	registerShell(lynx, window, {}, { stateFile: join(folder, "state.json"), controls });
	assert.deepEqual(applied, ["system"]);
	listener();
	assert.equal(updates.length, 0);
	appearance = { ...appearance, colorScheme: "dark" };
	listener();
	assert.equal(updates.at(-1).colorScheme, "dark");
	await run(null, { method: "setColorScheme", args: ["light"] });
	assert.equal(updates.at(-1).colorScheme, "light");
	assert.deepEqual(applied, ["system", "light"]);

	appearance = { ...appearance, scrollbarAutoHide: false };
	listener();
	assert.equal(updates.at(-1).colorScheme, "light");
	assert.equal(updates.at(-1).scrollbarAutoHide, false);
	const lateListener = listener;
	window.emit("closed");
	assert.equal(listener, null);
	appearance = { ...appearance, scrollbarAutoHide: true };
	lateListener();
	assert.equal(updates.at(-1).scrollbarAutoHide, false);
});

test("desktop shell tells the page when its window is minimized or hidden", (t) => {
	const folder = mkdtempSync(join(tmpdir(), "sveltynx-active-"));
	t.after(() => rmSync(folder, { recursive: true, force: true }));
	const window = new EventEmitter();
	const updates = [];
	window.setGlobalProps = ({ isActive }) => updates.push(isActive);
	const lynx = { lynxBridge: { handle() {}, removeHandler() {} } };
	const props = {};
	registerShell(lynx, window, props, { stateFile: join(folder, "state.json") });
	assert.equal(props.isActive, true);
	// The window shows for the first time, which is no news.
	window.emit("show");
	window.emit("minimize");
	window.emit("restore");
	window.emit("hide");
	window.emit("show");
	window.emit("closed");
	window.emit("hide");
	assert.deepEqual(updates, [false, true, false, true]);
});
