const { mkdirSync } = require("node:fs");
const { join, resolve } = require("node:path");
const lynx = require("lynxtron");
const config = require("./config.json");
const { app, devtool, LynxWindow, Menu } = lynx;
const appFile = (file) => (file ? resolve(__dirname, file) : undefined);
const { registerNativeModules, registerShell } = require(appFile(config.nativeModules));

let controls;
if (config.notifications && config.controls) {
	controls = require(appFile(config.controls));
	controls.initializeNotifications?.();
}

let window;
let globalProps;
let link = config.link;
let opened = 0;
app.setName(config.name);
config.bundle = appFile(config.bundle);
config.sqlite = appFile(config.sqlite);
config.audioApi = appFile(config.audioApi);
config.frameProcessors = config.frameProcessors?.map(({ library, processors }) => ({
	library: appFile(library),
	processors,
}));
config.dataDirectory = config.packaged ? join(app.getPath("appData"), config.id) : __dirname;
if (config.packaged) {
	mkdirSync(config.dataDirectory, { recursive: true });
	app.setPath("userData", config.dataDirectory);
}
/** Opens one of the app's own links in the page: true when the URL is one. */
function openLink(url) {
	const scheme = `${config.scheme.toLowerCase()}:`;
	if (url.slice(0, scheme.length).toLowerCase() !== scheme) return false;
	link = url;
	if (window && globalProps) {
		globalProps.openedLink = link;
		globalProps.openedAt = String(++opened);
		window.setGlobalProps(globalProps);
	}
	return true;
}
app.on("open-url", (event, url) => {
	if (openLink(url)) event.preventDefault();
});
// Windows hands a link to a new process: it passes it to this one and quits. A sign-in session's
// redirect comes back the same way (windows/controls.cjs).
const primary = process.platform !== "win32" || app.requestSingleInstanceLock();
// A scheme of two letters or more: a drive letter is a path.
const isLink = (argument) => /^[a-z][a-z0-9+.-]+:/i.test(argument);
if (!primary) app.exit(0);
else if (process.platform === "win32") {
	const first = process.argv.slice(1).find(isLink);
	if (first) {
		const scheme = `${config.scheme.toLowerCase()}:`;
		if (first.slice(0, scheme.length).toLowerCase() === scheme) link = first;
	}
	app.on("second-instance", (_event, argv) => {
		const url = argv.slice(1).find(isLink);
		if (url && !controls?.deliverLink?.(url)) openLink(url);
		if (window) {
			if (window.isMinimized()) window.restore();
			window.focus();
		}
	});
	if (config.packaged && config.scheme) app.setAsDefaultProtocolClient(config.scheme);
}
app.on("window-all-closed", () => app.quit());
app
	.whenReady()
	.then(() => {
		if (!primary) return;
		if (!controls && config.controls) controls = require(appFile(config.controls));
		if (process.env.SVELTYNX_DESKTOP_DEVTOOL === "1") devtool.setDevToolEnabled(true);
		// Before the window, so that on Windows it starts with its menu bar hidden behind Alt.
		Menu.setApplicationMenu(
			Menu.buildFromTemplate([
				{ label: config.name, submenu: [{ role: "about" }, { role: "quit" }] },
				{ role: "editMenu" },
				{ role: "windowMenu" },
			]),
		);
		window = new LynxWindow({
			title: config.name,
			width: 1000,
			height: 720,
			show: false,
			// The system's window material shows through wherever the page paints nothing.
			...(process.platform === "darwin"
				? {
						transparent: true,
						vibrancy: "window",
						visualEffectState: "followWindow",
						backgroundColor: "#00000000",
					}
				: {}),
			lynxPreference: { preload: join(__dirname, "preload.cjs") },
			// Windows 11 apps keep their menu behind Alt and draw on Mica; WinUI's NavigationView
			// extends the content into the title bar.
			...(process.platform === "win32" && {
				autoHideMenuBar: true,
				backgroundMaterial: "mica",
				backgroundColor: "#00000000",
			}),
		});
		globalProps = {
			platform: "desktop",
			desktopOs:
				process.platform === "darwin"
					? "macos"
					: process.platform === "win32"
						? "windows"
						: "linux",
			desktopSync: Boolean(controls),
			locale: Intl.DateTimeFormat().resolvedOptions().locale,
			desktopElements: !config.controls
				? []
				: process.platform === "win32"
					? // WinUI 3 controls, when the Windows App Runtime could start.
						(controls?.elements ?? [])
					: [
							"sveltynx-desktop-button",
							"sveltynx-desktop-text-field",
							"sveltynx-desktop-checkbox",
							"sveltynx-desktop-switch",
							"native-appkit-segmented-control",
							"native-appkit-pop-up-button",
							"native-appkit-slider",
							"native-appkit-progress-indicator",
							"native-appkit-sidebar",
							"native-appkit-toolbar",
							"native-appkit-toolbar-tabs",
							"native-appkit-date-picker",
							"native-appkit-stepper",
							"native-appkit-color-well",
							"native-appkit-level-indicator",
							"native-appkit-separator",
							"native-appkit-secure-text-field",
							"native-appkit-link",
							"native-appkit-label",
							"native-appkit-disclosure",
							"native-appkit-context-menu",
							"native-appkit-table",
							"native-appkit-alert",
							"native-camera",
							"native-video",
							"native-video-surface",
						],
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
			...(link && { link }),
		};
		globalProps.desktopModules = registerNativeModules(lynx, window, controls, globalProps, config);
		registerShell(lynx, window, globalProps, {
			stateFile: join(config.dataDirectory, "state.json"),
			controls,
		});

		window.once("ready-to-show", () => window.show());
		if (controls) {
			window.on("resize", () => {
				globalProps.desktopViewport = window.getContentSize();
				window.setGlobalProps(globalProps);
			});
		}
		if (controls?.winui === false && controls.winuiError) {
			console.warn(`WinUI 3 controls are off: ${controls.winuiError}`);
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
