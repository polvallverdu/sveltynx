import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { readColors } from "./colors.js";
import type { ResolvedConfig } from "./config.js";
import { nativePackages, packageList } from "./dev-app.js";
import { iconKey, iosAlternateIconName, iosIcons, writeIcons } from "./icons.js";
import { syncIosSharing } from "./ios-sharing.js";
import { syncIosWidgets } from "./ios-widgets.js";
import { findModules, swiftPackage } from "./modules.js";
import type { Ports } from "./ports.js";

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

/** Xcode puts the alternate icons of the asset catalog into the app, for `setAlternateIconName`. */
function alternateIcons(config: ResolvedConfig): string {
	const names = config.alternateAppIcons.map(({ name }) => iosAlternateIconName(name));
	if (!names.length) return "";
	return `ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = ${names.join(" ")}\nASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = YES\n`;
}

/** iOS's own pictures for quick actions, by the names that `expo-quick-actions` gives them. */
export const SHORTCUT_ICON_TYPES = [
	"compose",
	"play",
	"pause",
	"add",
	"location",
	"search",
	"share",
	"prohibit",
	"contact",
	"home",
	"markLocation",
	"favorite",
	"love",
	"cloud",
	"invitation",
	"confirmation",
	"mail",
	"message",
	"date",
	"time",
	"capturePhoto",
	"captureVideo",
	"task",
	"taskCompleted",
	"alarm",
	"bookmark",
	"shuffle",
	"audio",
	"update",
];

/** The quick actions of `sveltynx.config.js`, as Info.plist has the static ones. */
export function shortcutItems(config: ResolvedConfig): Record<string, unknown>[] {
	return config.quickActions.actions.map((action) => {
		const icon = action.icon ?? undefined;
		const picture: Record<string, string> = {};
		if (icon?.startsWith("symbol:"))
			picture.UIApplicationShortcutItemIconSymbolName = icon.slice(7);
		else if (icon?.startsWith("asset:")) picture.UIApplicationShortcutItemIconFile = icon.slice(6);
		else if (icon && SHORTCUT_ICON_TYPES.includes(icon)) {
			picture.UIApplicationShortcutItemIconType = `UIApplicationShortcutIconType${icon[0]?.toUpperCase()}${icon.slice(1)}`;
		} else if (icon) picture.UIApplicationShortcutItemIconFile = icon;
		// A property list has no null.
		const params = Object.fromEntries(
			Object.entries(action.params ?? {}).filter(
				([, value]) => value !== null && value !== undefined,
			),
		);
		return {
			UIApplicationShortcutItemType: action.id,
			UIApplicationShortcutItemTitle: action.title,
			...(action.subtitle && { UIApplicationShortcutItemSubtitle: action.subtitle }),
			...picture,
			...(Object.keys(params).length && { UIApplicationShortcutItemUserInfo: params }),
		};
	});
}

/** A property list's value, in XML. */
function plist(value: unknown, indent = ""): string {
	const inner = `${indent}\t`;
	if (typeof value === "string") return `${indent}<string>${escapeXml(value)}</string>`;
	if (typeof value === "boolean") return `${indent}<${value}/>`;
	if (typeof value === "number")
		return Number.isInteger(value)
			? `${indent}<integer>${value}</integer>`
			: `${indent}<real>${value}</real>`;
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

/** Updates the generated plist setting in projects created before the Debug plist existed. */
function syncDebugInfoPlist(root: string): void {
	const file = path.join(root, "ios", "App.xcodeproj", "project.pbxproj");
	if (!fs.existsSync(file)) return;
	const project = fs.readFileSync(file, "utf8");
	const updated = project.replace(
		/\t\t[A-F\d]+ \/\* Debug \*\/ = \{\n\t\t\tisa = XCBuildConfiguration;[\s\S]*?\n\t\t\};/g,
		(configuration) =>
			configuration.replace(
				/(\bINFOPLIST_FILE = "?\.\.\/\.sveltynx\/ios\/)Info\.plist("?;)/,
				"$1Info.Debug.plist$2",
			),
	);
	if (updated !== project) write(file, updated);
}

/**
 * Xcode makes the bundle's name from the product's, over the one in Info.plist, and iOS says it
 * before a sign-in. So the App target takes the product's name from `app.xcconfig`, and keeps the
 * file, the program and the Swift module that everything else knows as App. Only that target does,
 * as the extensions would inherit these from the project.
 */
function syncAppName(root: string): void {
	const file = path.join(root, "ios", "App.xcodeproj", "project.pbxproj");
	if (!fs.existsSync(file)) return;
	const project = fs.readFileSync(file, "utf8");
	const list =
		/ \/\* App \*\/ = \{\s+isa = PBXNativeTarget;\s+buildConfigurationList = ([A-F\d]+)/.exec(
			project,
		)?.[1];
	const ids = new RegExp(`\\t${list}\\b[^{}]*= \\{[^{}]*buildConfigurations = \\(([^)]*)`).exec(
		project,
	)?.[1];
	const updated = project.replace(
		/\t\t([A-F\d]+) \/\* [^*]+ \*\/ = \{\n\t\t\tisa = XCBuildConfiguration;[\s\S]*?\n\t\t\};/g,
		(configuration, id) =>
			ids?.includes(id)
				? // An app that was given another name there keeps it.
					configuration.replace(/^(\t+)PRODUCT_NAME = "?App"?;$/m, (_, indent) =>
						Object.entries({
							EXECUTABLE_NAME: "App",
							PRODUCT_MODULE_NAME: "App",
							PRODUCT_NAME: '"$(SVELTYNX_APP_NAME)"',
							WRAPPER_NAME: "App.app",
						})
							.filter(([key]) => key === "PRODUCT_NAME" || !configuration.includes(`\t${key} = `))
							.map(([key, value]) => `${indent}${key} = ${value};`)
							.join("\n"),
					)
				: configuration,
	);
	if (updated !== project) write(file, updated);
}

/** A name as an `.xcconfig` file has it. Xcode names files by it too, which takes no slash. */
const settingOf = (name: string) =>
	name
		.replace(/\s+/g, " ")
		.replaceAll("/", "-")
		.replaceAll("$", () => "$$");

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

	merge(info, {
		CFBundleDisplayName: config.name,
		CFBundleName: config.name,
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
		// With its own encryption the answer is the developer's, and App Store Connect asks for it.
		...(!config.sqlite.useSQLCipher && { ITSAppUsesNonExemptEncryption: false }),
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
	});
	const shortcuts = shortcutItems(config);
	if (shortcuts.length) merge(info, { UIApplicationShortcutItems: shortcuts });
	if (config.media.backgroundPlayback) merge(info, { UIBackgroundModes: ["audio"] });
	if (config.location.isIosBackgroundLocationEnabled)
		merge(info, { UIBackgroundModes: ["location"] });
	if (config.media.recording) merge(info, { NSMicrophoneUsageDescription: config.media.recording });
	if (config.maps.userLocation) {
		merge(info, { NSLocationWhenInUseUsageDescription: config.maps.userLocation });
	}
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
	w(
		"app.xcconfig",
		`PRODUCT_BUNDLE_IDENTIFIER = ${bundleId(config.id)}
MARKETING_VERSION = ${config.version}
CURRENT_PROJECT_VERSION = ${config.build}
SVELTYNX_APP_NAME = ${settingOf(String(info.CFBundleName))}
${alternateIcons(config)}`,
	);
	const debugInfo = structuredClone(info);
	merge(debugInfo, {
		NSLocalNetworkUsageDescription: "Connect to the development server on your computer.",
		SveltynxNativePackages: packageList(nativePackages(root).ios),
	});
	const urlTypes = Array.isArray(debugInfo.CFBundleURLTypes) ? debugInfo.CFBundleURLTypes : [];
	debugInfo.CFBundleURLTypes = [
		...urlTypes,
		{ CFBundleURLName: "sveltynx-dev", CFBundleURLSchemes: ["sveltynx-dev"] },
	];
	w("Info.Debug.plist", plistFile(debugInfo));
	syncDebugInfoPlist(root);
	syncAppName(root);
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

	// The icons, the splash screen's picture and the quick actions' pictures, from one file each.
	writeIcons(path.join(folder, catalog), iconKey(config), () => iosIcons(config));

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
	w(
		"modules/Package.swift",
		swiftPackage(modules, (when) => chosenIn(config, when)),
	);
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

/** Whether a choice such as `maps.ios=maplibre` is the config's. */
export function chosenIn(config: ResolvedConfig, when: string): boolean {
	const [key = "", value] = when.split("=");
	let found: unknown = config;
	for (const part of key.split(".")) found = (found as Record<string, unknown> | undefined)?.[part];
	return String(found) === value;
}
