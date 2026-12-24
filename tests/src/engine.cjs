// Runs a script for the phone's main thread with stand-ins for the engine, and prints whether it left the
// function that draws a page. It draws nothing.
const fs = require("node:fs");
const vm = require("node:vm");

/** Can be called, made with `new`, and has every property. */
const anything = () =>
	new Proxy(() => {}, {
		get(target, key) {
			if (key === Symbol.toPrimitive) return () => "";
			if (key === "then") return undefined;
			return key === "prototype" ? target.prototype : anything();
		},
		apply: anything,
		construct: anything,
	});
const props = {
	platform: "android",
	locale: "en-US",
	colorScheme: "light",
	safeArea: { top: 0, right: 0, bottom: 0, left: 0 },
	window: { width: 400, height: 800 },
	keyboard: false,
};
const answers = { has: true, call: { value: "file:///folder" } };
const nativeModule = { invoke: (method) => answers[method] };

const source = fs.readFileSync(process.argv[2], "utf8");
for (const [name] of source.matchAll(/\b__[A-Z]\w+\b/g)) globalThis[name] ??= anything();
Object.assign(globalThis, {
	__globalProps: props,
	SystemInfo: { platform: "Android" },
	NativeModules: new Proxy({}, { get: () => nativeModule }),
	lynx: new Proxy({}, { get: (_, key) => (key === "__globalProps" ? props : anything()) }),
});
vm.runInThisContext(source, { filename: "main-thread.js" });
process.stdout.write(`${typeof globalThis.renderPage}\n`);
process.exit();
