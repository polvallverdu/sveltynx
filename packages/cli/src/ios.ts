import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { readColors } from "./colors.js";
import type { ResolvedConfig } from "./config.js";
import { syncIosSharing } from "./ios-sharing.js";
import { syncIosWidgets } from "./ios-widgets.js";
import { findModules, swiftPackage } from "./modules.js";
import { PHONE_PORTS, type Ports } from "./ports.js";

const escapeXml = (text: string) =>
	text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** Apple's ids are letters, digits, hyphens and dots. */
export const bundleId = (id: string) => id.replace(/_/g, "-");

/** The host of a server that only the phone's own network reaches, which App Transport Security allows. */
const isLocal = (url: URL) => url.hostname === "localhost" || url.hostname.endsWith(".local");

/** Where the libraries of every app are fetched to, once, since Lynx's are a few gigabytes. */
export const packages = path.join(os.homedir(), "Library/Caches/sveltynx/ios-packages");

const color = (hex: string): [number, number, number] => [
	Number.parseInt(hex.slice(1, 3), 16),
	Number.parseInt(hex.slice(3, 5), 16),
	Number.parseInt(hex.slice(5, 7), 16),
];

/** A PNG, from the pixels `pixel` gives, `[r, g, b, a]` from 0 to 255. */
function png(
	size: number,
	pixel: (x: number, y: number) => [number, number, number, number],
	alpha: boolean,
): Buffer {
	const channels = alpha ? 4 : 3;
	const rows = Buffer.alloc((size * channels + 1) * size);
	for (let y = 0; y < size; y++) {
		const row = y * (size * channels + 1);
		for (let x = 0; x < size; x++) {
			const [r, g, b, a] = pixel(x, y);
			const at = row + 1 + x * channels;
			rows[at] = r;
			rows[at + 1] = g;
			rows[at + 2] = b;
			if (alpha) rows[at + 3] = a;
		}
	}
	const chunk = (type: string, data: Buffer) => {
		const body = Buffer.concat([Buffer.from(type), data]);
		const length = Buffer.alloc(4);
		length.writeUInt32BE(data.length);
		const crc = Buffer.alloc(4);
		crc.writeUInt32BE(zlib.crc32(body));
		return Buffer.concat([length, body, crc]);
	};
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header[8] = 8;
	header[9] = alpha ? 6 : 2;
	return Buffer.concat([
		Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
		chunk("IHDR", header),
		chunk("IDAT", zlib.deflateSync(rows)),
		chunk("IEND", Buffer.alloc(0)),
	]);
}

/** What the icon is without a file: Svelte's orange, in a circle, as on Android. */
function circle(size: number, background: string | undefined): Buffer {
	const [r, g, b] = color("#ff3e00");
	const radius = size * 0.28;
	const [br, bg, bb] = color(background ?? "#ffffff");
	return png(
		size,
		(x, y) => {
			// A pixel's share inside the circle, from a grid of four by four points.
			let inside = 0;
			for (let i = 0; i < 4; i++) {
				for (let j = 0; j < 4; j++) {
					const dx = x + (i + 0.5) / 4 - size / 2;
					const dy = y + (j + 0.5) / 4 - size / 2;
					if (dx * dx + dy * dy <= radius * radius) inside++;
				}
			}
			const share = inside / 16;
			return background
				? [
						Math.round(br + (r - br) * share),
						Math.round(bg + (g - bg) * share),
						Math.round(bb + (b - bb) * share),
						255,
					]
				: [r, g, b, Math.round(255 * share)];
		},
		!background,
	);
}

/** Writes a file, but only if it changed, as Xcode does its work again for a file with a new date. */
function write(file: string, content: string | Buffer) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const bytes = typeof content === "string" ? Buffer.from(content) : content;
	if (!fs.existsSync(file) || !fs.readFileSync(file).equals(bytes)) fs.writeFileSync(file, bytes);
}

const json = (value: unknown) => `${JSON.stringify(value, null, "\t")}\n`;
const author = { author: "xcode", version: 1 };

/** Adds the values of one property list to another. Lists join, and the last value wins. */
function merge(into: Record<string, unknown>, from: Record<string, unknown> = {}) {
	for (const [key, value] of Object.entries(from)) {
		const old = into[key];
		if (Array.isArray(old) && Array.isArray(value)) into[key] = [...new Set([...old, ...value])];
		else into[key] = value;
	}
}

/** A link to a folder. Swift takes packages and files only from inside its own. */
function link(target: string, from: string) {
	const there = fs.lstatSync(from, { throwIfNoEntry: false });
	if (there?.isSymbolicLink() && fs.existsSync(from)) {
		if (fs.realpathSync(from) === fs.realpathSync(target)) return;
	}
	if (there) fs.rmSync(from, { recursive: true, force: true });
	fs.mkdirSync(path.dirname(from), { recursive: true });
	fs.symlinkSync(target, from, "dir");
}

/** Resizes a picture. `sips` comes with macOS, which iOS apps need to be built on anyway. */
function resize(from: string, to: string, size: number) {
	fs.mkdirSync(path.dirname(to), { recursive: true });
	const { status, error } = spawnSync(
		"sips",
		["-z", String(size), String(size), "-s", "format", "png", from, "--out", to],
		{ stdio: "ignore" },
	);
	if (error || status !== 0)
		throw new Error(`The icon ${from} could not be resized to ${size} pixels`);
}

/**
 * The picture on a color, without its alpha: App Store Connect refuses an icon that can be seen
 * through. `sips` cannot do that itself, but a BMP from it has the pixels as they are.
 */
function flatten(file: string, background: string) {
	const seen = spawnSync("sips", ["-g", "hasAlpha", file], { encoding: "utf8" });
	if (!seen.stdout.includes("hasAlpha: yes")) return;
	const bitmap = `${file}.bmp`;
	const { status } = spawnSync("sips", ["-s", "format", "bmp", file, "--out", bitmap], {
		stdio: "ignore",
	});
	const bytes = status === 0 ? fs.readFileSync(bitmap) : Buffer.alloc(0);
	fs.rmSync(bitmap, { force: true });
	// Blue, green, red and alpha. Rows go from the bottom up, unless the height is negative.
	if (bytes.length < 54 || bytes.readUInt16LE(28) !== 32)
		throw new Error(`The icon could not be put on its background. Use a PNG without transparency`);
	const [start, size, height] = [
		bytes.readUInt32LE(10),
		bytes.readInt32LE(18),
		bytes.readInt32LE(22),
	];
	const [r, g, b] = color(background);
	const mix = (over: number, under: number, alpha: number) =>
		Math.round(under + ((over - under) * alpha) / 255);
	const flat = png(
		size,
		(x, y) => {
			const at = start + ((height < 0 ? y : size - 1 - y) * size + x) * 4;
			const [blue = 0, green = 0, red = 0, alpha = 0] = bytes.subarray(at, at + 4);
			return [mix(red, r, alpha), mix(green, g, alpha), mix(blue, b, alpha), 255];
		},
		false,
	);
	fs.writeFileSync(file, flat);
}

/** A property list's value, in XML. */
function plist(value: unknown, indent = ""): string {
	const inner = `${indent}\t`;
	if (typeof value === "string") return `${indent}<string>${escapeXml(value)}</string>`;
	if (typeof value === "boolean") return `${indent}<${value}/>`;
	if (typeof value === "number") return `${indent}<integer>${value}</integer>`;
	if (Array.isArray(value)) {
		return `${indent}<array>\n${value.map((item) => plist(item, inner)).join("\n")}\n${indent}</array>`;
	}
	const entries = Object.entries(value as Record<string, unknown>);
	if (!entries.length) return `${indent}<dict/>`;
	return `${indent}<dict>\n${entries
		.map(([key, item]) => `${inner}<key>${escapeXml(key)}</key>\n${plist(item, inner)}`)
		.join("\n")}\n${indent}</dict>`;
}

export const plistFile = (value: Record<string, unknown>) =>
	`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
${plist(value)}
</plist>
`;

/** Why the app uses a part of iOS that Apple wants a reason for. */
const reason = (category: string, ...reasons: string[]) => ({
	NSPrivacyAccessedAPIType: `NSPrivacyAccessedAPICategory${category}`,
	NSPrivacyAccessedAPITypeReasons: reasons,
});

/**
 * Apple's privacy manifest. It is one for the whole app, as Lynx and the modules become part of the
 * app's own program, and Lynx brings none. It says what the app's data is used for too, which only
 * the app knows, so that part comes from `sveltynx.config.js`.
 */
function privacyInfo(parts: (Record<string, unknown> | undefined)[]): Record<string, unknown> {
	const info: Record<string, unknown> = {
		NSPrivacyTracking: false,
		NSPrivacyTrackingDomains: [],
		NSPrivacyCollectedDataTypes: [],
	};
	const reasons = new Map<string, Set<string>>();
	const ours = {
		NSPrivacyAccessedAPITypes: [
			// `localStorage`, and Lynx's settings.
			reason("UserDefaults", "CA92.1"),
			// Lynx's engine measures time, and its libraries look at the app's own files.
			reason("SystemBootTime", "35F9.1"),
			reason("FileTimestamp", "C617.1"),
		],
	};
	for (const part of [ours, ...parts]) {
		const { NSPrivacyAccessedAPITypes: used = [], ...rest } = part ?? {};
		merge(info, rest);
		for (const one of used as ReturnType<typeof reason>[]) {
			const known = reasons.get(one.NSPrivacyAccessedAPIType) ?? new Set();
			for (const why of one.NSPrivacyAccessedAPITypeReasons) known.add(why);
			reasons.set(one.NSPrivacyAccessedAPIType, known);
		}
	}
	info.NSPrivacyAccessedAPITypes = [...reasons].map(([type, why]) => ({
		NSPrivacyAccessedAPIType: type,
		NSPrivacyAccessedAPITypeReasons: [...why],
	}));
	return info;
}

/**
 * Writes what the Xcode project in `ios/` takes from `sveltynx.config.js`, next to the project
 * instead of in it, so that the project stays the app's own to change.
 */
export function syncIos(root: string, config: ResolvedConfig): void {
	const folder = path.join(root, ".sveltynx", "ios");
	const server = config.server ? new URL(config.server) : undefined;
	const w = (name: string, content: string | Buffer) => write(path.join(folder, name), content);
	const modules = findModules(root).filter(({ manifest }) => manifest.ios);
	const info: Record<string, unknown> = {};
	const entitlements: Record<string, unknown> = {};
	for (const { manifest } of modules) {
		merge(info, manifest.ios?.infoPlist);
		merge(entitlements, manifest.ios?.entitlements);
	}

	const classes = (kind: "modules" | "elements") =>
		Object.fromEntries(
			modules.flatMap(({ id, manifest }) =>
				Object.entries(manifest.ios?.[kind] ?? {}).map(([name, type]) => [name, `${id}.${type}`]),
			),
		);

	w(
		"app.xcconfig",
		`PRODUCT_BUNDLE_IDENTIFIER = ${bundleId(config.id)}
MARKETING_VERSION = ${config.version}
CURRENT_PROJECT_VERSION = ${config.build}
`,
	);
	merge(info, {
		CFBundleDisplayName: config.name,
		// The App Store lists these, and the app's page in Settings offers them.
		...(config.languages.length && {
			CFBundleDevelopmentRegion: config.languages[0],
			CFBundleLocalizations: config.languages,
			UIPrefersShowingLanguageSettings: true,
		}),
		// Links that start with the scheme open the app.
		CFBundleURLTypes: [
			{ CFBundleURLName: bundleId(config.id), CFBundleURLSchemes: [config.scheme] },
		],
		ITSAppUsesNonExemptEncryption: false,
		UIApplicationSceneManifest: {
			UIApplicationSupportsMultipleScenes: false,
			UISceneConfigurations: {},
		},
		UILaunchScreen: { UIColorName: "SveltynxSplash", UIImageName: "SveltynxSplash" },
		UISupportedInterfaceOrientations: [
			"UIInterfaceOrientationPortrait",
			"UIInterfaceOrientationLandscapeLeft",
			"UIInterfaceOrientationLandscapeRight",
		],
		"UISupportedInterfaceOrientations~ipad": [
			"UIInterfaceOrientationPortrait",
			"UIInterfaceOrientationPortraitUpsideDown",
			"UIInterfaceOrientationLandscapeLeft",
			"UIInterfaceOrientationLandscapeRight",
		],
		// The computer's servers, in development. A released app needs a server with https.
		NSAppTransportSecurity: {
			NSAllowsLocalNetworking: true,
			...(server?.protocol === "http:" && !isLocal(server) && { NSAllowsArbitraryLoads: true }),
		},
		// The Swift class of each native module and element, which the app looks up by name.
		SveltynxModules: classes("modules"),
		SveltynxElements: classes("elements"),
		...(config.media.scanner.ios === false && { SveltynxScanner: false }),
		SveltynxServer: config.server,
		// What `@sveltynx/store-review` opens.
		...(config.ios.appStoreUrl && { SveltynxAppStoreUrl: config.ios.appStoreUrl }),
		SveltynxDevBundle: `http://localhost:${PHONE_PORTS.native}`,
		SveltynxDevServer: `http://localhost:${PHONE_PORTS.web}`,
	});
	if (config.media.backgroundPlayback) merge(info, { UIBackgroundModes: ["audio"] });
	if (config.media.recording) merge(info, { NSMicrophoneUsageDescription: config.media.recording });
	merge(info, config.ios.infoPlist);
	const sharing = config.sharing.ios;
	if (sharing) {
		info.SveltynxShareAppGroup = sharing.appGroupId;
		info.SveltynxShareAppScheme = config.scheme;
	}
	syncIosSharing(root, config, w, plistFile);
	// `@sveltynx/widgets`: an extension with the widgets and Live Activities, and an App Group.
	const widgets = syncIosWidgets(root, config, modules, w, plistFile) && config.widgets;
	if (widgets) {
		merge(info, {
			SveltynxWidgetsAppGroup: widgets.groupIdentifier,
			SveltynxWidgetsPush: widgets.enablePushNotifications,
			NSSupportsLiveActivities: true,
			...(widgets.frequentUpdates && { NSSupportsLiveActivitiesFrequentUpdates: true }),
		});
	}
	for (const [key, value] of Object.entries(info)) {
		if (typeof value === "string") info[key] = value.replaceAll("$(PRODUCT_NAME)", config.name);
	}
	w("Info.plist", plistFile(info));
	if (server?.protocol === "https:") {
		merge(entitlements, {
			"com.apple.developer.associated-domains": [`applinks:${server.hostname}`],
		});
	}
	merge(entitlements, config.ios.entitlements);
	if (sharing)
		merge(entitlements, { "com.apple.security.application-groups": [sharing.appGroupId] });
	if (widgets) {
		merge(entitlements, { "com.apple.security.application-groups": [widgets.groupIdentifier] });
		// "sveltynx ios --store" makes it "production".
		if (widgets.enablePushNotifications && !("aps-environment" in entitlements))
			merge(entitlements, { "aps-environment": "development" });
	}
	w("App.entitlements", plistFile(entitlements));
	w(
		"PrivacyInfo.xcprivacy",
		plistFile(
			privacyInfo([
				...modules.map(({ manifest }) => manifest.ios?.privacyInfo),
				config.ios.privacyInfo,
			]),
		),
	);

	const catalog = "Assets.xcassets";
	w(`${catalog}/Contents.json`, json({ info: author }));
	const colorset = (name: string, light: string, dark: string) => {
		const component = (hex: string) => {
			const [r, g, b] = color(hex);
			return {
				alpha: "1.000",
				red: `0x${hex.slice(1, 3)}`,
				green: `0x${hex.slice(3, 5)}`,
				blue: `0x${hex.slice(5, 7)}`,
				_: [r, g, b],
			};
		};
		const entry = (hex: string, appearances?: unknown) => {
			const { _, ...components } = component(hex);
			return {
				color: { "color-space": "srgb", components },
				idiom: "universal",
				...(appearances ? { appearances } : {}),
			};
		};
		w(
			`${catalog}/${name}.colorset/Contents.json`,
			json({
				colors: [entry(light), entry(dark, [{ appearance: "luminosity", value: "dark" }])],
				info: author,
			}),
		);
	};
	colorset("SveltynxSplash", config.splash.background, config.splash.darkBackground);
	const { light, dark } = readColors(root);
	colorset("AccentColor", light.primary ?? "#007aff", dark.primary ?? "#0a84ff");

	// The icon: the file, at the size Xcode wants, or the same orange circle as on Android.
	const icon = path.join(folder, catalog, "AppIcon.appiconset/icon.png");
	const splash = path.join(folder, catalog, "SveltynxSplash.imageset/icon.png");
	if (config.icon) {
		resize(config.icon, icon, 1024);
		flatten(icon, config.iconBackground);
		resize(config.icon, splash, 360);
	} else {
		write(icon, circle(1024, config.iconBackground));
		write(splash, circle(360, undefined));
	}
	w(
		`${catalog}/AppIcon.appiconset/Contents.json`,
		json({
			images: [{ filename: "icon.png", idiom: "universal", platform: "ios", size: "1024x1024" }],
			info: author,
		}),
	);
	// The launch screen shows the image at its own size in points, so this is the 360 pixels at 3x.
	w(
		`${catalog}/SveltynxSplash.imageset/Contents.json`,
		json({ images: [{ filename: "icon.png", idiom: "universal", scale: "3x" }], info: author }),
	);

	// The Swift package of the library, found from the app, as the project takes it from here.
	const library = path.dirname(
		createRequire(import.meta.url).resolve("@sveltynx/ios/package.json"),
	);
	link(library, path.join(folder, "package"));

	// The modules' Swift files, behind links that the generated package next to them names.
	const sources = path.join(folder, "modules", "Sources");
	const ids = new Set(["SveltynxModules", ...modules.flatMap(({ id }) => [id, `${id}_c`])]);
	for (const old of fs.existsSync(sources) ? fs.readdirSync(sources) : []) {
		if (!ids.has(old)) fs.rmSync(path.join(sources, old), { recursive: true, force: true });
	}
	for (const { id, folder, manifest } of modules) {
		link(path.join(folder, String(manifest.ios?.path)), path.join(sources, id));
		if (manifest.ios?.c) link(path.join(folder, manifest.ios.c), path.join(sources, `${id}_c`));
	}
	// Their built frameworks, which a binary target must find inside the package.
	const binaries = path.join(folder, "modules", "Binaries");
	fs.rmSync(binaries, { recursive: true, force: true });
	for (const { folder, manifest } of modules) {
		for (const file of manifest.ios?.xcframeworks ?? []) {
			link(path.join(folder, file), path.join(binaries, path.basename(file)));
		}
	}
	w("modules/Sources/SveltynxModules/Modules.swift", "// Swift wants a file in every target.\n");
	w("modules/Package.swift", swiftPackage(modules));
}

function run(command: string, args: string[], options: { quiet?: boolean; cwd?: string } = {}) {
	const { status, error } = spawnSync(command, args, {
		cwd: options.cwd,
		stdio: options.quiet ? "ignore" : "inherit",
	});
	if (error) throw error;
	if (status !== 0) throw new Error(`${path.basename(command)} ${args.join(" ")} failed`);
}

interface Simulator {
	udid: string;
	name: string;
	state: string;
	runtime: string;
}

function simulators(): Simulator[] {
	const { stdout, status } = spawnSync(
		"xcrun",
		["simctl", "list", "devices", "available", "--json"],
		{
			encoding: "utf8",
		},
	);
	if (status !== 0) {
		throw new Error("Xcode was not found. Install it from the App Store, and run it once");
	}
	const { devices } = JSON.parse(stdout) as {
		devices: Record<string, { udid: string; name: string; state: string }[]>;
	};
	return Object.entries(devices).flatMap(([runtime, list]) =>
		runtime.includes("iOS") ? list.map((device) => ({ ...device, runtime })) : [],
	);
}

/** The runtime's version, as a number to sort by: `...iOS-17-0` is 17.0. */
const version = (runtime: string) => {
	const [, major = "0", minor = "0"] = /iOS-(\d+)-(\d+)/.exec(runtime) ?? [];
	return Number(major) + Number(minor) / 100;
};

/** The one named, or the one that runs, or an iPhone of the newest iOS. */
function pick(device: string | undefined): Simulator {
	const found = simulators();
	if (device) {
		const chosen = found.find((one) => one.udid === device || one.name === device);
		if (!chosen) {
			throw new Error(
				`There is no simulator ${device}. "xcrun simctl list devices" has them. For a phone, open ios/App.xcodeproj in Xcode`,
			);
		}
		return chosen;
	}
	const booted = found.find((one) => one.state === "Booted");
	if (booted) return booted;
	const phones = found
		.filter((one) => one.name.startsWith("iPhone"))
		.sort((a, b) => version(b.runtime) - version(a.runtime));
	const first = phones[0];
	if (!first) {
		throw new Error(
			"There is no iPhone simulator. Add one in Xcode, under Window > Devices and Simulators",
		);
	}
	return first;
}

/** Builds the app, and installs and opens it in a simulator. */
export function runIos(
	root: string,
	config: ResolvedConfig,
	{
		release,
		device,
		ports,
	}: { release: boolean; device?: string | undefined; ports?: Ports | undefined },
): void {
	const project = path.join(root, "ios", "App.xcodeproj");
	if (!fs.existsSync(project)) throw new Error(`There is no Xcode project in ${project}`);
	const simulator = pick(device);
	if (simulator.state !== "Booted") {
		console.log(`Starting ${simulator.name}`);
		run("xcrun", ["simctl", "boot", simulator.udid]);
	}
	// The window is only for looking. The app runs without it, so a failure to open it is not one.
	const developer = spawnSync("xcode-select", ["-p"], { encoding: "utf8" }).stdout.trim();
	spawnSync(
		"open",
		[
			"-a",
			path.join(developer, "Applications/Simulator.app"),
			"--args",
			"-CurrentDeviceUDID",
			simulator.udid,
		],
		{ stdio: "ignore" },
	);
	run("xcrun", ["simctl", "bootstatus", simulator.udid, "-b"], { quiet: true });

	const type = release ? "Release" : "Debug";
	const derived = path.join(root, ".sveltynx", "ios", "build");
	fs.mkdirSync(packages, { recursive: true });
	run("xcodebuild", [
		"-project",
		project,
		"-scheme",
		"App",
		"-configuration",
		type,
		"-destination",
		`platform=iOS Simulator,id=${simulator.udid}`,
		"-derivedDataPath",
		derived,
		"-clonedSourcePackagesDirPath",
		packages,
		"-quiet",
		"build",
	]);
	const app = path.join(derived, "Build/Products", `${type}-iphonesimulator`, "App.app");
	const id = bundleId(config.id);
	run("xcrun", ["simctl", "install", simulator.udid, app]);
	// A simulator shares the computer's network, so it is told the ports that are in use.
	const env = {
		...process.env,
		...(ports && {
			SIMCTL_CHILD_SVELTYNX_DEV_BUNDLE: `http://localhost:${ports.native}`,
			SIMCTL_CHILD_SVELTYNX_DEV_SERVER: `http://localhost:${ports.web}`,
		}),
	};
	const { status } = spawnSync(
		"xcrun",
		["simctl", "launch", "--terminate-running-process", simulator.udid, id],
		{
			stdio: "inherit",
			env,
		},
	);
	if (status !== 0) throw new Error(`The app ${id} did not start`);
}
