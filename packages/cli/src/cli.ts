import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { addComponents } from "./add.js";
import { buildAndroid, connectPhones, runAndroid, syncAndroid } from "./android.js";
import { buildForStore, checkStore, createKey } from "./android-store.js";
import { type ResolvedConfig, readConfig } from "./config.js";
import { prepareMacRuntime } from "./desktop-macos.js";
import { type DesktopFiles, packageMacApp } from "./desktop-package.js";
import { buildWindowsDesktop } from "./desktop-windows.js";
import { describeDev, lanAddress } from "./dev-app.js";
import { runIos, syncIos } from "./ios.js";
import { appleProblems, buildForAppStore, checkAppStore } from "./ios-store.js";
import { findModules, findPackageManifest, type NativePackage } from "./modules.js";
import { type Ports, runningPorts, takePorts } from "./ports.js";
import { runTheme } from "./theme-command.js";
import { describeBundle, prepareUpdate, writeUpdate } from "./updates.js";

const HELP = `sveltynx <command>

  dev                 Starts the website and the phone's bundle. Both reload on save. Prints a QR
                      code that opens the project in the app's debug build
    --host <address>  The address phones on the Wi-Fi reach this computer at, if not the one found
    --localhost       Only this computer, and phones on a cable, can reach the servers
  android             Builds the app, installs it on a phone or emulator, and starts dev
    --release         The app as users get it. It does not start dev
    --device <id>     Which one, if several are connected. "adb devices" lists them
    --build           Only builds it, without a phone. It says where the file is
    --store           Only builds it, signed for Google Play, into store/
    --quest           For Meta Quest: without Google Play services, with Meta's manifest. Also
                      with --release, --build and --store
  ios                 Builds the app, installs it in the iOS Simulator, and starts dev
    --release         The app as users get it. It does not start dev
    --device <id>     Which simulator, by name or id. "xcrun simctl list devices" lists them
    --store           Only builds it for real iPhones, signed for the App Store, into store/
    --store --upload  And sends it to App Store Connect
    --store --unsigned  All but the signature, to try it without an Apple account
  key                 Makes the key that android --store signs the app with. Once for each app
  build               Builds the website and the phone's bundle
  update              Builds only the phone's bundle, for installed apps to update to
    --out <folder>    What your website serves as /_app/sveltynx/. The update is added to it
  desktop             Pre-alpha, unusable. Builds the Lynx bundle and opens it in
                      Lynxtron
    --link <url>      Opens a route via its deep link
    --package         On macOS, writes a standalone .app into .sveltynx/desktop/package
  add <name...>       Copies components into src/lib/components/ui. Without a name it lists them
    --force           Writes over files that are there
  theme [preset]      Writes the colors and radii of a preset to src/theme.json, src/app.css and
                      the Tailwind config. Without a preset it applies src/theme.json again
    --check           Only says what is wrong with the theme. Exit code 1 if something is
`;

const root = process.cwd();
const fromApp = createRequire(path.join(root, "package.json"));

/** The file behind a package's command. Its folder is found first, as `exports` may hide the file. */
function bin(require: NodeJS.Require, name: string, command = name): string {
	const manifest = findPackageManifest(require, name);
	if (!manifest) throw new Error(`${name} is not installed`);
	const { bin } = JSON.parse(fs.readFileSync(manifest, "utf8"));
	return path.join(path.dirname(manifest), typeof bin === "string" ? bin : bin[command]);
}

const start = (file: string, args: string[], env = {}): ChildProcess =>
	spawn(process.execPath, [file, ...args], {
		cwd: root,
		stdio: "inherit",
		env: { ...process.env, ...env },
	});

const finish = (child: ChildProcess) =>
	new Promise<void>((resolve, reject) => {
		child.on("error", reject);
		child.on("exit", (code) => {
			if (code === 0) resolve();
			else reject(new Error("The build failed"));
		});
	});

const vite = (...args: string[]) => start(bin(fromApp, "vite"), args);
const rspeedy = (command: string, env = {}) =>
	start(
		bin(createRequire(import.meta.url), "@lynx-js/rspeedy", "rspeedy"),
		[command, "--config", fileURLToPath(new URL("./rspeedy.config.js", import.meta.url))],
		env,
	);

/** Prints the QR code and the addresses once the phone's server answers, after the servers' own lines. */
async function announce(
	config: ResolvedConfig,
	ports: Ports,
	host: string | undefined,
	signal: AbortSignal,
) {
	for (let tries = 0; tries < 600 && !signal.aborted; tries++) {
		await new Promise((resolve) => setTimeout(resolve, 500));
		const answer = await fetch(`http://localhost:${ports.native}/__sveltynx/manifest`).catch(
			() => undefined,
		);
		if (signal.aborted) return false;
		if (!answer?.ok) continue;
		console.log(describeDev(config.id, ports, host));
		return true;
	}
	return false;
}

async function buildDesktopSQLite(
	headers: string,
	host: string,
	desktop: string,
	useSQLCipher: boolean,
): Promise<string | undefined> {
	let manifest: string;
	try {
		manifest = fromApp.resolve("@sveltynx/sqlite/package.json");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "MODULE_NOT_FOUND") return;
		throw error;
	}
	const source = path.join(path.dirname(manifest), "native");
	const include = path.join(source, "include");
	const object = path.join(desktop, "sqlite.o");
	const addon = path.join(desktop, "sqlite.node");
	const build = (command: string, args: string[]) =>
		finish(spawn(command, args, { cwd: root, stdio: "inherit" }));

	await build("clang", [
		"-O2",
		"-fvisibility=hidden",
		...(useSQLCipher ? ["-DSVELTYNX_SQLCIPHER"] : []),
		"-I",
		include,
		"-c",
		path.join(source, "sveltynx_sqlite.c"),
		"-o",
		object,
	]);
	await build("clang++", [
		"-std=c++17",
		"-O2",
		"-bundle",
		"-undefined",
		"dynamic_lookup",
		"-I",
		headers,
		"-I",
		include,
		path.join(host, "sqlite", "addon.cc"),
		object,
		"-o",
		addon,
	]);
	return addon;
}

/**
 * @sveltynx/audio-api's engine as audio-api.node, when the app has the package. On Windows,
 * `importLibrary` is lynxtron.dll's import library, which the addon takes N-API from.
 */
async function buildDesktopAudioApi(
	headers: string,
	host: string,
	desktop: string,
	modules: NativePackage[],
	importLibrary?: string,
): Promise<string | undefined> {
	const module = modules.find(({ name }) => name === "@sveltynx/audio-api");
	if (!module) return;
	const { buildAudioApi } = createRequire(import.meta.url)(
		path.join(host, "audio-api-build.cjs"),
	) as {
		buildAudioApi(options: {
			module: string;
			output: string;
			include: string;
			importLibrary?: string;
		}): Promise<string | undefined>;
	};
	return buildAudioApi({
		module: module.folder,
		output: path.join(desktop, "audio-api.node"),
		include: headers,
		importLibrary,
	});
}

async function buildDesktopFrameProcessors(desktop: string, modules: NativePackage[]) {
	const names = new Set<string>();
	const libraries = [];
	for (const { id, name, manifest, folder } of modules) {
		if (!manifest.macos) continue;
		const { path: sources, frameProcessors = {} } = manifest.macos;
		const entries = Object.entries(frameProcessors);
		if (!entries.length) continue;
		if (!sources)
			throw new Error(`The macOS camera frame processors in ${name} need a source path`);
		for (const [name, className] of entries) {
			if (!name || typeof className !== "string" || !className) {
				throw new Error("macos.frameProcessors needs nonempty names and Objective-C classes");
			}
			if (names.has(name)) throw new Error(`Duplicate macOS camera frame processor ${name}`);
			names.add(name);
		}
		const source = path.resolve(folder, sources);
		const files = fs
			.readdirSync(source, { recursive: true, withFileTypes: true })
			.filter((file) => file.isFile() && file.name.endsWith(".swift"))
			.map((file) => path.join(file.parentPath, file.name))
			.sort();
		if (!files.length) throw new Error(`No Swift sources for macOS frame processors in ${name}`);
		const library = path.join(desktop, `frame-processors-${id}.dylib`);
		await finish(
			spawn(
				"swiftc",
				[
					"-emit-library",
					"-module-cache-path",
					path.join(desktop, "swift-module-cache"),
					"-module-name",
					`sveltynx_${id}`,
					"-o",
					library,
					...files,
				],
				{
					cwd: root,
					stdio: "inherit",
				},
			),
		);
		libraries.push({ library, processors: frameProcessors });
	}
	return libraries;
}

/** SvelteKit writes the tsconfig that the app's own one extends. A fresh checkout has none yet. */
async function sync(): Promise<void> {
	if (fs.existsSync(path.join(root, "node_modules/$app/tsconfig.json"))) return;
	await finish(start(bin(fromApp, "@sveltejs/kit", "svelte-kit"), ["sync"]));
}

interface DevOptions {
	host?: string | undefined;
	localhost: boolean;
}

/** Starts both servers. `then` runs once they have their ports. */
async function dev(
	config: ResolvedConfig,
	{ host, localhost }: DevOptions,
	launch?: { beforeServers?: (ports: Ports) => void; afterServers?: (ports: Ports) => void },
): Promise<void> {
	if (runningPorts(root)) throw new Error('"sveltynx dev" is running for this project already');
	const ports = await takePorts(root);
	launch?.beforeServers?.(ports);
	// Phones on the Wi-Fi reach them too, as with Expo, unless --localhost.
	const children = [
		vite(
			"dev",
			"--port",
			String(ports.web),
			"--strictPort",
			"--host",
			localhost ? "localhost" : "0.0.0.0",
		),
		rspeedy("dev", localhost ? { SVELTYNX_DEV_LOCALHOST: "1" } : {}),
	];
	const startup = new AbortController();
	const listening = announce(
		config,
		ports,
		localhost ? undefined : (host ?? lanAddress()),
		startup.signal,
	);
	// A phone may be connected later, or its cable pulled out.
	const connect = () => connectPhones(ports);
	connect();
	const timer = setInterval(connect, 5000);
	const stop = () => {
		startup.abort();
		clearInterval(timer);
		for (const child of children) child.kill();
	};
	for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stop);
	for (const child of children) child.on("exit", stop);
	const finished = Promise.all(
		children.map((child) => new Promise((resolve) => child.on("exit", resolve))),
	);
	if (launch?.afterServers) {
		try {
			if (await listening) launch.afterServers(ports);
			else if (!startup.signal.aborted) throw new Error("The development server did not answer");
		} catch (error) {
			stop();
			await finished;
			throw error;
		}
	}
	await finished;
}

async function main(): Promise<void> {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			release: { type: "boolean", default: false },
			package: { type: "boolean", default: false },
			build: { type: "boolean", default: false },
			store: { type: "boolean", default: false },
			quest: { type: "boolean", default: false },
			unsigned: { type: "boolean", default: false },
			upload: { type: "boolean", default: false },
			device: { type: "string" },
			link: { type: "string" },
			force: { type: "boolean", default: false },
			check: { type: "boolean", default: false },
			host: { type: "string" },
			out: { type: "string" },
			localhost: { type: "boolean", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
	});
	const [command, ...names] = positionals;
	if (values.help || !command) return console.log(HELP);
	if (command === "add") return addComponents(root, names, values.force);
	if (command === "theme") return runTheme(root, names[0], values.check);
	if (values.quest && command !== "android") throw new Error("--quest is for android");
	if (values.build && command !== "android") {
		throw new Error("--build is for android. On a Mac there is: sveltynx ios --store --unsigned");
	}
	const { out } = values;
	if (command === "update" ? !out : out !== undefined)
		throw new Error('--out <folder> goes with "sveltynx update", which needs it');
	const config = await readConfig(root);
	if (command === "update" && !config.updates)
		throw new Error("Installed apps look for no updates. Set updates: true in sveltynx.config.js");
	if (command === "key") return createKey(root, config);
	if (["dev", "build", "update", "android", "ios", "desktop"].includes(command)) await sync();
	const devOptions = { host: values.host, localhost: values.localhost };
	if (command === "dev") return dev(config, devOptions);
	if (command === "build") {
		await finish(rspeedy("build"));
		// The plugin in the website's vite.config.js takes it from there.
		const update = prepareUpdate(root, config) ?? "";
		return finish(start(bin(fromApp, "vite"), ["build"], { SVELTYNX_UPDATE: update }));
	}
	if (command === "update" && out) {
		await finish(rspeedy("build"));
		writeUpdate(root, config, path.resolve(root, out));
		return console.log(`The update is in ${out}`);
	}
	if (command === "desktop") {
		console.warn(
			"sveltynx desktop is pre-alpha and unusable: most of it is broken or untried, and it will change. Do not build anything with it.",
		);
		if (values.package && process.platform !== "darwin") {
			throw new Error("Standalone desktop packaging is currently available on macOS");
		}
		let nativeModules: string;
		try {
			nativeModules = fromApp.resolve("@sveltynx/desktop");
		} catch {
			throw new Error(
				"sveltynx desktop needs the desktop host. Add it with: bun add -d @sveltynx/desktop @lynx-js/lynxtron@0.0.34 @lynx-js/lynx-library-headers@0.0.34",
			);
		}
		const host = path.dirname(nativeModules);
		await finish(rspeedy("build"));
		const desktop = path.join(root, ".sveltynx", "desktop");
		fs.mkdirSync(desktop, { recursive: true });
		const macModules = process.platform === "darwin" ? findModules(root) : undefined;
		let controls: string | undefined;
		let sqlite: string | undefined;
		let audioApi: string | undefined;
		let frameProcessors: Awaited<ReturnType<typeof buildDesktopFrameProcessors>> | undefined;
		// The native addons build only when the app depends on @lynx-js/lynx-library-headers.
		const headers = fromApp.resolve
			.paths("@lynx-js/lynx-library-headers")
			?.map((folder) => path.join(folder, "@lynx-js", "lynx-library-headers", "include"))
			.find((folder) => fs.existsSync(path.join(folder, "lynx", "registration.h")));
		if (process.platform === "win32") {
			controls = await buildWindowsDesktop(fromApp, host, desktop, headers);
			if (headers) {
				// buildWindowsDesktop made sure of the runtime, whose lynxtron.dll exports N-API.
				const { importLibraryPath } = fromApp("@lynx-js/lynxtron/native-paths") as {
					importLibraryPath: string;
				};
				audioApi = await buildDesktopAudioApi(
					headers,
					host,
					desktop,
					findModules(root),
					importLibraryPath,
				);
			}
		}
		if (macModules) {
			if (headers) {
				controls = path.join(desktop, "controls.node");
				await finish(
					spawn(
						"clang++",
						[
							"-std=c++17",
							"-fobjc-arc",
							"-bundle",
							"-undefined",
							"dynamic_lookup",
							"-framework",
							"AppKit",
							"-framework",
							"IOKit",
							"-framework",
							"SystemConfiguration",
							"-framework",
							"AuthenticationServices",
							"-framework",
							"LocalAuthentication",
							"-framework",
							"Security",
							"-framework",
							"WebKit",
							"-framework",
							"UniformTypeIdentifiers",
							"-framework",
							"AVFoundation",
							"-framework",
							"AVKit",
							"-framework",
							"MediaPlayer",
							"-framework",
							"QuartzCore",
							"-framework",
							"CoreMedia",
							"-framework",
							"CoreImage",
							"-framework",
							"CoreVideo",
							"-framework",
							"ImageIO",
							"-framework",
							"Photos",
							"-framework",
							"Vision",
							"-framework",
							"EventKit",
							"-framework",
							"Contacts",
							"-framework",
							"ContactsUI",
							"-framework",
							"CoreLocation",
							"-framework",
							"StoreKit",
							"-framework",
							"UserNotifications",
							"-I",
							headers,
							path.join(host, "macos", "controls.mm"),
							path.join(host, "macos", "appkit-controls.mm"),
							path.join(host, "macos", "appkit-window.mm"),
							path.join(host, "macos", "appkit-more.mm"),
							path.join(host, "macos", "contacts.mm"),
							path.join(host, "macos", "contacts-model.mm"),
							path.join(host, "macos", "contacts-picker.mm"),
							path.join(host, "macos", "contacts-form.mm"),
							path.join(host, "macos", "speech.mm"),
							path.join(host, "macos", "calendar.mm"),
							path.join(host, "macos", "calendar-model.mm"),
							path.join(host, "macos", "calendar-sheet.mm"),
							path.join(host, "macos", "localization.mm"),
							path.join(host, "macos", "location.mm"),
							path.join(host, "macos", "notifications.mm"),
							path.join(host, "macos", "mail-composer.mm"),
							path.join(host, "macos", "system.mm"),
							path.join(host, "macos", "picker.mm"),
							path.join(host, "macos", "browser.mm"),
							path.join(host, "macos", "application.mm"),
							path.join(host, "macos", "apple-authentication.mm"),
							path.join(host, "macos", "crypto.mm"),
							path.join(host, "macos", "synchronous-modules.mm"),
							path.join(host, "macos", "file-picker.mm"),
							path.join(host, "macos", "local-authentication.mm"),
							path.join(host, "macos", "secure-store.mm"),
							path.join(host, "macos", "sharing.mm"),
							path.join(host, "macos", "image-picker.mm"),
							path.join(host, "macos", "image-cropper.mm"),
							path.join(host, "macos", "movie-trim.mm"),
							path.join(host, "macos", "audio.mm"),
							path.join(host, "macos", "audio-recorder.mm"),
							path.join(host, "macos", "video-player.mm"),
							path.join(host, "macos", "video-fairplay.mm"),
							path.join(host, "macos", "video-view.mm"),
							path.join(host, "macos", "video-picture-in-picture.mm"),
							path.join(host, "macos", "camera-sheet.mm"),
							path.join(host, "macos", "camera-view.mm"),
							path.join(host, "macos", "frame-processor.mm"),
							path.join(host, "macos", "barcodes.mm"),
							"-o",
							controls,
						],
						{ cwd: root, stdio: "inherit" },
					),
				);
				sqlite = await buildDesktopSQLite(headers, host, desktop, config.sqlite.useSQLCipher);
				audioApi = await buildDesktopAudioApi(headers, host, desktop, macModules);
				frameProcessors = await buildDesktopFrameProcessors(desktop, macModules);
			}
		}
		const files: DesktopFiles = {
			name: config.name,
			id: config.id,
			version: config.version,
			build: config.build,
			server: config.server,
			bundle: path.join(root, ".sveltynx", "bundle", "main.lynx.bundle"),
			scheme: config.scheme ?? config.id,
			nativeModules,
			http: path.join(host, "http.cjs"),
			controls,
			sqlite,
			audioApi,
			scanner: config.media.scanner.macos,
			frameProcessors,
			backgroundPlayback: config.media.backgroundPlayback,
			recording: Boolean(config.media.recording),
			notifications: macModules?.some((module) => module.name === "@sveltynx/notifications"),
			mailComposer: macModules?.some((module) => module.name === "@sveltynx/mail-composer"),
			link: values.link,
		};
		if (values.package && macModules) {
			const runtime = await prepareMacRuntime(fromApp, desktop, config, macModules, "release");
			const app = packageMacApp(runtime, desktop, files);
			console.log(`Packaged ${path.relative(root, app)}`);
			return;
		}
		fs.copyFileSync(path.join(host, "launcher.cjs"), path.join(desktop, "main.cjs"));
		fs.copyFileSync(path.join(host, "preload.cjs"), path.join(desktop, "preload.cjs"));
		fs.writeFileSync(
			path.join(desktop, "package.json"),
			JSON.stringify({ name: config.id, main: "./main.cjs" }),
		);
		fs.writeFileSync(path.join(desktop, "config.json"), JSON.stringify(files));
		const child = macModules
			? spawn(await prepareMacRuntime(fromApp, desktop, config, macModules), [desktop], {
					cwd: root,
					stdio: "inherit",
				})
			: start(bin(fromApp, "@lynx-js/lynxtron", "lynxtron"), [desktop]);
		const stop = () => child.kill();
		process.on("SIGINT", stop);
		process.on("SIGTERM", stop);
		try {
			await finish(child);
		} finally {
			process.off("SIGINT", stop);
			process.off("SIGTERM", stop);
		}
		return;
	}
	if (command === "android") {
		const { quest } = values;
		const key = values.store && checkStore(root, config);
		syncAndroid(root, config, quest);
		if ((values.release || values.store) && !config.server) {
			console.warn(
				'The app has no "server" in sveltynx.config.js, so it can only show what needs none.',
			);
		}
		await finish(rspeedy("build"));
		describeBundle(root, config);
		if (key) return buildForStore(root, config, key, quest);
		if (values.build) return buildAndroid(root, values.release, quest);
		const { release, device } = values;
		const ports = runningPorts(root);
		if (release || ports) return runAndroid(root, config, { release, device, ports, quest });
		return dev(config, devOptions, {
			beforeServers: (ports) => runAndroid(root, config, { release, device, ports, quest }),
		});
	}
	if (command === "ios") {
		if (process.platform !== "darwin") {
			throw new Error("iOS apps can only be built on a Mac, with Xcode");
		}
		const { store, unsigned, upload } = values;
		if ((unsigned || upload) && (!store || unsigned === upload))
			throw new Error("--unsigned and --upload go with --store, one at a time");
		const key = store && !unsigned ? checkAppStore(root, config) : undefined;
		const found = unsigned ? appleProblems(config) : [];
		if (found.length) throw new Error(found.join("\n"));
		syncIos(root, config);
		if ((values.release || store) && !config.server) {
			console.warn(
				'The app has no "server" in sveltynx.config.js, so it can only show what needs none.',
			);
		}
		await finish(rspeedy("build"));
		describeBundle(root, config);
		if (store) return buildForAppStore(root, config, { key, upload });
		const { release, device } = values;
		const ports = runningPorts(root);
		if (release || ports)
			return runIos(root, config, { release, device, ports: release ? undefined : ports });
		return dev(config, devOptions, {
			afterServers: (ports) => runIos(root, config, { release, device, ports }),
		});
	}
	throw new Error(`There is no command "${command}"\n\n${HELP}`);
}

main().catch((error: Error) => {
	console.error(`\n${error.message}\n`);
	process.exitCode = 1;
});
