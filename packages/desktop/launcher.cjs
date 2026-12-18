const { join } = require("node:path");
const lynx = require("@lynx-js/lynxtron");
const config = require("./config.json");
const { registerNativeModules, registerShell } = require(config.nativeModules);
const { app, devtool, LynxWindow, Menu } = lynx;

let window;

app.setName(config.name);
app.on("window-all-closed", () => app.quit());
app
	.whenReady()
	.then(() => {
		const controls = config.controls ? require(config.controls) : undefined;
		if (process.env.SVELTYNX_DESKTOP_DEVTOOL === "1") devtool.setDevToolEnabled(true);
		window = new LynxWindow({
			title: config.name,
			width: 1000,
			height: 720,
			show: false,
			lynxPreference: { preload: join(__dirname, "preload.cjs") },
		});
		const globalProps = {
			platform: "desktop",
			locale: Intl.DateTimeFormat().resolvedOptions().locale,
			desktopElements: config.controls
				? [
						"sveltynx-desktop-button",
						"sveltynx-desktop-text-field",
						"sveltynx-desktop-checkbox",
						"sveltynx-desktop-switch",
						"native-camera",
						"native-video",
						"native-video-surface",
					]
				: [],
			desktopConstants: {
				Application: {
					info: {
						applicationName: config.name,
						applicationId: config.id,
						nativeApplicationVersion: config.version ?? null,
						nativeBuildVersion: config.build === undefined ? null : String(config.build),
					},
				},
			},
			...(config.server && { server: config.server }),
			...(config.link && { link: config.link }),
		};
		globalProps.desktopModules = registerNativeModules(lynx, window, controls, globalProps, config);
		registerShell(lynx, window, globalProps, {
			stateFile: join(__dirname, "state.json"),
			controls,
		});

		Menu.setApplicationMenu(
			Menu.buildFromTemplate([
				{ label: config.name, submenu: [{ role: "about" }, { role: "quit" }] },
				{ role: "editMenu" },
				{ role: "windowMenu" },
			]),
		);
		window.once("ready-to-show", () => window.show());
		if (controls) {
			window.on("resize", () => {
				globalProps.desktopViewport = window.getContentSize();
				window.setGlobalProps(globalProps);
			});
		}
		window.on("--lynx-error", (...args) => console.error(...args));
		if (!window.loadFile(config.bundle, { globalProps })) {
			throw new Error(`Lynxtron could not load ${config.bundle}`);
		}
	})
	.catch((error) => {
		console.error(error);
		app.exit(1);
	});
