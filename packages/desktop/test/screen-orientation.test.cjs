const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const test = require("node:test");
const { createScreenOrientation } = require("../screen-orientation.cjs");

test("orientation follows the app window and observes resizing only on request", () => {
	const window = new EventEmitter();
	let size = [1000, 720];
	window.getContentSize = () => size;
	const changes = [];
	const port = createScreenOrientation(window, (name, value) => changes.push([name, value]));
	const call = (method, ...args) => port.methods.get(method)(...args);
	const resize = (width, height) => {
		size = [width, height];
		window.emit("resize");
	};

	assert.equal(call("getOrientation"), 3);
	assert.equal(call("supportsOrientationLock", 0), true);
	assert.equal(call("supportsOrientationLock", 1), true);
	assert.equal(call("supportsOrientationLock", 2), false);
	assert.throws(() => call("lock", 2), { nativeCode: "ERR_UNSUPPORTED_ORIENTATION_LOCK" });
	assert.equal(window.listenerCount("resize"), 0);

	call("$observe", "change", true);
	call("$observe", "change", true);
	resize(500, 700);
	resize(450, 650);
	resize(0, 0);
	resize(900, 650);
	assert.deepEqual(changes, [
		["ScreenOrientation.change", { orientationLock: 0, orientationInfo: { orientation: 1 } }],
		["ScreenOrientation.change", { orientationLock: 0, orientationInfo: { orientation: 3 } }],
	]);

	call("$observe", "change", false);
	resize(450, 450);
	assert.equal(call("getOrientation"), 1);
	assert.equal(changes.length, 2);
	call("$observe", "change", true);
	port.close();
	assert.equal(window.listenerCount("resize"), 0);
});
