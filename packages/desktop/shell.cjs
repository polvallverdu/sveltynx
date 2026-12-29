const { readFileSync, renameSync, writeFileSync } = require("node:fs");

function readState(path) {
	try {
		const value = JSON.parse(readFileSync(path, "utf8"));
		const storage = Object.entries(value.storage ?? {}).filter(
			([, value]) => typeof value === "string",
		);
		return {
			storage: Object.fromEntries(storage),
			history: typeof value.history === "string" ? value.history : null,
			colorSchemeChoice: ["light", "dark", "system"].includes(value.colorSchemeChoice)
				? value.colorSchemeChoice
				: "system",
		};
	} catch {
		return { storage: {}, history: null, colorSchemeChoice: "system" };
	}
}

function registerShell(lynx, window, globalProps, { stateFile, controls }) {
	const channel = "sveltynx:host";
	const state = readState(stateFile);
	let closed = false;
	const systemColors = () => controls?.readAppearance() ?? { colorScheme: "light" };

	function applyTheme() {
		const colors = systemColors();
		const { colorSchemeChoice } = state;
		const colorScheme = colorSchemeChoice === "system" ? colors.colorScheme : colorSchemeChoice;
		const changed =
			globalProps.colorSchemeChoice !== colorSchemeChoice ||
			globalProps.colorScheme !== colorScheme ||
			globalProps.scrollbarAutoHide !== colors.scrollbarAutoHide ||
			globalProps.accentColor !== colors.accentColor;
		Object.assign(globalProps, colors, { colorSchemeChoice, colorScheme });
		return changed;
	}

	function applyWindowAppearance() {
		controls?.setWindowAppearance?.(window.getNativeWindowHandle(), state.colorSchemeChoice);
	}

	applyWindowAppearance();
	controls?.observeAppearance?.(() => {
		if (!closed && applyTheme()) window.setGlobalProps(globalProps);
	});
	applyTheme();
	Object.assign(globalProps, { storage: state.storage, history: state.history });

	// The page counts as active until its window is minimized or hidden, also behind another one.
	globalProps.isActive = true;
	function tellActive(isActive) {
		if (closed || globalProps.isActive === isActive) return;
		globalProps.isActive = isActive;
		window.setGlobalProps(globalProps);
	}
	for (const event of ["minimize", "hide"]) window.on(event, () => tellActive(false));
	for (const event of ["restore", "show"]) window.on(event, () => tellActive(true));

	function save() {
		const temp = `${stateFile}.${process.pid}.tmp`;
		writeFileSync(temp, JSON.stringify(state), { mode: 0o600 });
		renameSync(temp, stateFile);
	}

	const commands = new Map([
		[
			"setItem",
			(key, value) => {
				Object.defineProperty(state.storage, String(key), {
					value: String(value),
					enumerable: true,
					configurable: true,
					writable: true,
				});
				save();
			},
		],
		[
			"removeItem",
			(key) => {
				delete state.storage[String(key)];
				save();
			},
		],
		[
			"keepHistory",
			(history) => {
				state.history = typeof history === "string" ? history : null;
				save();
			},
		],
		[
			"setColorScheme",
			(choice) => {
				if (!["light", "dark", "system"].includes(choice)) return;
				state.colorSchemeChoice = choice;
				save();
				applyWindowAppearance();
				if (applyTheme()) window.setGlobalProps(globalProps);
			},
		],
		[
			"openUrl",
			async (value) => {
				const address = new URL(value);
				if (!["http:", "https:", "mailto:", "tel:"].includes(address.protocol)) return false;
				await lynx.shell.openExternal(address.href);
				return true;
			},
		],
	]);

	lynx.lynxBridge.handle(channel, async (_event, request) => {
		const run = commands.get(request?.method);
		if (!run || !Array.isArray(request.args)) return null;
		try {
			return (await run(...request.args)) ?? null;
		} catch {
			return request.method === "openUrl" ? false : null;
		}
	});
	window.once("closed", () => {
		closed = true;
		controls?.observeAppearance?.(null);
		lynx.lynxBridge.removeHandler(channel);
	});
}

module.exports = { registerShell };
