const { existsSync } = require("node:fs");
const { resolve } = require("node:path");
const lynx = require("@lynx-js/lynxtron");
const { app, devtool, LynxWindow, Menu } = lynx;
const { registerNativeModules } = require("../../packages/desktop/native.cjs");

const started = performance.now();
const example = process.argv.includes("--gallery") ? "gallery" : "hello";
const bundle = resolve(
	__dirname,
	"../../examples",
	example,
	example === "gallery" ? ".sveltynx/bundle/main.lynx.bundle" : "dist/main.lynx.bundle",
);
const globalProps = {
	platform: "desktop",
	colorScheme: "light",
	...(example === "gallery" && { server: "http://127.0.0.1:4173" }),
	...(example === "gallery" &&
		process.argv.includes("--components") && {
			link: "sveltynx-gallery://components",
		}),
};

let window;
app.on("window-all-closed", () => app.quit());
app
	.whenReady()
	.then(() => {
		if (!existsSync(bundle)) throw new Error(`Build the ${example} bundle first: ${bundle}`);
		if (process.env.SVELTYNX_DESKTOP_DEVTOOL === "1") devtool.setDevToolEnabled(true);

		window = new LynxWindow({
			width: 560,
			height: 720,
			title: "Sveltynx Desktop",
			show: false,
			...(example === "gallery" && {
				lynxPreference: { preload: resolve(__dirname, "preload.cjs") },
			}),
		});
		globalProps.desktopModules = registerNativeModules(lynx, window);
		window.once("ready-to-show", () => {
			window.show();
			const menuCheck = process.argv.includes("--check-menu=components")
				? "components"
				: process.argv.includes("--check-menu")
					? "theme"
					: null;
			if (menuCheck) {
				setTimeout(
					() => Menu.getApplicationMenu()?.getMenuItemById(menuCheck)?.click({}, window),
					3000,
				);
			}
			console.log(
				JSON.stringify({
					example,
					readyMs: Math.round(performance.now() - started),
					rssBytes: process.memoryUsage.rss(),
				}),
			);
		});
		window.on("--lynx-error", (...args) => console.error("Lynx error", ...args));

		Menu.setApplicationMenu(
			Menu.buildFromTemplate([
				{
					label: "Sveltynx",
					submenu: [
						{
							id: "theme",
							label: "Toggle light/dark",
							accelerator: "CmdOrCtrl+Shift+I",
							click() {
								globalProps.colorScheme = globalProps.colorScheme === "light" ? "dark" : "light";
								window.setGlobalProps(globalProps);
							},
						},
						...(example === "gallery"
							? [
									{
										id: "components",
										label: "Open Components",
										click() {
											window.setGlobalProps({
												...globalProps,
												openedLink: "sveltynx-gallery://components",
												openedAt: new Date().toISOString(),
											});
										},
									},
								]
							: []),
						{ role: "quit" },
					],
				},
			]),
		);

		if (!window.loadFile(bundle, { globalProps })) throw new Error(`Lynxtron rejected ${bundle}`);
	})
	.catch((error) => {
		console.error(error);
		app.exit(1);
	});
