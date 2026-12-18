const { createClipboard } = require("./clipboard.cjs");
const { createDialogs } = require("./dialogs.cjs");
const { createHaptics, createKeepAwake } = require("./power.cjs");
const { registerShell } = require("./shell.cjs");

const channel = "sveltynx:module";

function registerNativeModules(lynx, window, controls) {
	const notify = (name, value) => {
		window.sendGlobalEvent("sveltynx:module-event", { name, data: { value } });
	};
	const modules = new Map([["Dialogs", createDialogs(lynx, window)]]);
	if (controls) {
		modules.set("Clipboard", createClipboard(lynx, controls, notify));
		modules.set("Haptics", createHaptics(controls));
		modules.set("KeepAwake", createKeepAwake(controls));
	}

	lynx.lynxBridge.handle(channel, async (_event, request) => {
		const { module, method, args } = request ?? {};
		const entry = modules.get(module);
		const invoke = entry?.methods.get(method);
		if (!invoke || !Array.isArray(args)) {
			return {
				error: {
					code: entry ? "ERR_METHOD_MISSING" : "ERR_MODULE_MISSING",
					message: `Desktop native method ${module}.${method} is unavailable`,
				},
			};
		}
		try {
			return { value: (await invoke(...args)) ?? null };
		} catch (error) {
			return { error: { code: "ERR_DESKTOP_MODULE", message: String(error.message ?? error) } };
		}
	});

	window.once("closed", () => {
		for (const entry of modules.values()) entry.close();
		lynx.lynxBridge.removeHandler(channel);
	});

	return [...modules.keys()];
}

module.exports = { registerNativeModules, registerShell };
