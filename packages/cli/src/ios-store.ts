import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { folderOf, isForDevelopment, privateFolder } from "./android-store.js";
import type { ResolvedConfig } from "./config.js";
import { bundleId, packages, plistFile } from "./ios.js";
import { findModules } from "./modules.js";

/** A key of App Store Connect. With it Xcode gets the certificates and profiles by itself. */
export interface AppleKey {
	/** The ten letters and digits that Apple knows the developer account by. */
	team: string;
	/** The `.p8` file. */
	file: string;
	id: string;
	issuer: string;
}

const VARIABLES: Record<keyof AppleKey, string> = {
	team: "SVELTYNX_APPLE_TEAM",
	file: "SVELTYNX_APPLE_KEY",
	id: "SVELTYNX_APPLE_KEY_ID",
	issuer: "SVELTYNX_APPLE_KEY_ISSUER",
};

/** The key from the environment, or else the one in `credentials/ios.json`. */
export function findAppleKey(
	root: string,
	env: NodeJS.ProcessEnv = process.env,
): AppleKey | undefined {
	const names = Object.values(VARIABLES);
	const missing = names.filter((name) => !env[name]);
	let key: AppleKey;
	if (missing.length < names.length) {
		if (missing.length) throw new Error(`For the App Store, set ${missing.join(" and ")} too`);
		key = {
			team: String(env[VARIABLES.team]),
			file: path.resolve(root, String(env[VARIABLES.file])),
			id: String(env[VARIABLES.id]),
			issuer: String(env[VARIABLES.issuer]),
		};
	} else {
		const file = path.join(folderOf(root), "ios.json");
		if (!fs.existsSync(file)) return undefined;
		const { team, key: p8, keyId, issuer } = JSON.parse(fs.readFileSync(file, "utf8"));
		if (!team || !p8 || !keyId || !issuer)
			throw new Error(`${file} needs a team, a key, a keyId and an issuer`);
		key = { team, file: path.resolve(path.dirname(file), p8), id: keyId, issuer };
	}
	if (!/^[A-Z\d]{10}$/.test(key.team))
		throw new Error("Apple's team id is ten capital letters and digits, such as A1B2C3D4E5");
	if (!fs.existsSync(key.file)) throw new Error(`The key ${key.file} is not there`);
	return key;
}

/** What Apple would refuse, found before the build instead of after the upload. */
export function appleProblems({ id, version, build, server, ios }: ResolvedConfig): string[] {
	const found: string[] = [];
	if (/^com\.example\b/i.test(id))
		found.push(`Choose an "id" of your own. Apple gives each one to one account, not "${id}"`);
	if (!/^\d+(\.\d+){0,2}$/.test(version))
		found.push(`"version" must be up to three numbers, such as 1.2.0, not ${version}`);
	if (!Number.isInteger(build) || build < 1)
		found.push(`"build" must be a whole number from 1, not ${build}`);
	if (isForDevelopment(server))
		found.push(`Phones out there cannot use "server": ${server}. It needs an https address`);
	for (const [name, text] of Object.entries(ios.infoPlist)) {
		if (name.endsWith("UsageDescription") && !String(text).trim())
			found.push(`${name} is empty. Say what the app does with it`);
	}
	return found;
}

/** Stops before the build if it could not be signed, or Apple would refuse it. */
export function checkAppStore(root: string, config: ResolvedConfig): AppleKey {
	const found = appleProblems(config);
	if (found.length) throw new Error(found.join("\n"));
	const key = findAppleKey(root);
	if (key) return key;
	// The files go in there by hand, so git has to leave the folder out before they do.
	privateFolder(folderOf(root));
	throw new Error(
		`There is no Apple key to sign the app with. It needs a paid Apple developer account. Then:

  1. In App Store Connect, under Users and Access > Integrations, make a team key with the role Admin
  2. Put the AuthKey_….p8 file in credentials/
  3. Write credentials/ios.json beside it:
     { "team": "A1B2C3D4E5", "key": "AuthKey_….p8", "keyId": "…", "issuer": "…" }

The guide "Release" has every step. "sveltynx ios --store --unsigned" tries all but the signature`,
	);
}

/** Runs a tool that comes with Xcode, and gives what it says. */
function tool(command: string, args: string[]): string {
	const { status, stdout, stderr, error } = spawnSync("xcrun", [command, ...args], {
		encoding: "utf8",
		maxBuffer: 1 << 30,
	});
	if (error) throw error;
	if (status !== 0) throw new Error(`${command} failed: ${(stderr || stdout).trim()}`);
	return stdout;
}

/**
 * Runs xcodebuild with what it says in a file, as Lynx's libraries alone bring hundreds of warnings.
 * Only its errors are shown, and never its arguments, which say whose key it is.
 */
function xcodebuild(folder: string, name: string, args: string[], advice = ""): void {
	const log = path.join(folder, `${name}.log`);
	const output = fs.openSync(log, "w");
	const { status, error } = spawnSync("xcodebuild", args, { stdio: ["ignore", output, output] });
	fs.closeSync(output);
	if (error) throw error;
	if (status === 0) return;
	const lines = fs.readFileSync(log, "utf8").split("\n");
	const errors = new Set(lines.filter((line) => /(^|\s)error:/.test(line)));
	throw new Error(
		`Xcode could not ${name} the app. All it said is in ${log}\n\n${[...errors].slice(0, 20).join("\n")}${advice}`,
	);
}

const readPlist = (file: string) =>
	JSON.parse(tool("plutil", ["-convert", "json", "-o", "-", file]));

const inside = (folder: string) =>
	fs.existsSync(folder) ? fs.readdirSync(folder).map((name) => path.join(folder, name)) : [];
const frameworksOf = (app: string) =>
	inside(path.join(app, "Frameworks")).filter((file) => file.endsWith(".framework"));
/** The app's extensions, such as those of `@sveltynx/sharing` and `@sveltynx/widgets`. */
const extensionsOf = (app: string) =>
	inside(path.join(app, "PlugIns")).filter((file) => file.endsWith(".appex"));

interface Extension {
	name: string;
	info: Record<string, unknown>;
	/** How many frameworks it has inside, which the App Store refuses. */
	frameworks: number;
}

/** What Apple refuses in an app's extensions. */
export function extensionProblems(app: Record<string, unknown>, extensions: Extension[]): string[] {
	const found: string[] = [];
	for (const { name, info, frameworks } of extensions) {
		const id = String(info.CFBundleIdentifier ?? "");
		if (!id.startsWith(`${app.CFBundleIdentifier}.`))
			found.push(
				`The extension ${name} has the id ${id}, which has to start with ${app.CFBundleIdentifier}.`,
			);
		for (const key of ["CFBundleShortVersionString", "CFBundleVersion"]) {
			if (info[key] !== app[key])
				found.push(
					`The extension ${name} has ${key} ${info[key]}, and the app ${app[key]}. They have to be the same`,
				);
		}
		if (frameworks)
			found.push(`The extension ${name} has frameworks of its own inside. Only the app may`);
	}
	return found;
}

/**
 * The entitlements file of each target of the Xcode project, by the id it builds, as the project's
 * settings say. Extensions that the app added in Xcode are found the same way as ours.
 */
function entitlementsOfTargets(project: string): Map<string, string> {
	const { stdout, status } = spawnSync(
		"xcodebuild",
		[
			"-showBuildSettings",
			"-json",
			"-project",
			project,
			"-alltargets",
			"-configuration",
			"Release",
		],
		{ encoding: "utf8", maxBuffer: 1 << 28 },
	);
	if (status !== 0) throw new Error("xcodebuild could not read the settings of ios/App.xcodeproj");
	return entitlementsByTarget(JSON.parse(stdout));
}

/** The same, from what `xcodebuild -showBuildSettings -json` gives. */
export function entitlementsByTarget(
	targets: { buildSettings: Record<string, string | undefined> }[],
): Map<string, string> {
	const found = new Map<string, string>();
	for (const { buildSettings: settings } of targets) {
		const {
			PRODUCT_BUNDLE_IDENTIFIER: id,
			CODE_SIGN_ENTITLEMENTS: file,
			SRCROOT: root = "",
		} = settings;
		if (id && file) found.set(id, path.resolve(root, file));
	}
	return found;
}

/**
 * What Lynx's libraries lack for the App Store. They are part of the app's own program, and Xcode
 * leaves a folder for each with little more than its name, which App Store Connect reads.
 */
function repair(app: string): void {
	for (const framework of frameworksOf(app)) {
		const file = path.join(framework, "Info.plist");
		const { CFBundleShortVersionString: version = "" } = readPlist(file);
		// A version can only be numbers, and one of Lynx's is an alpha.
		const numbers = /^\d+(\.\d+){0,2}/.exec(version)?.[0];
		if (numbers && numbers !== version)
			tool("plutil", ["-replace", "CFBundleShortVersionString", "-string", numbers, file]);
	}
	// Apple wants a manifest from this one by name. Newer ones bring it, with the same reason: it
	// looks at how old the pictures are that it keeps.
	const pictures = path.join(app, "Frameworks/SDWebImage.framework");
	const manifest = path.join(pictures, "PrivacyInfo.xcprivacy");
	if (!fs.existsSync(pictures) || fs.existsSync(manifest)) return;
	fs.writeFileSync(
		manifest,
		plistFile({
			NSPrivacyTracking: false,
			NSPrivacyTrackingDomains: [],
			NSPrivacyCollectedDataTypes: [],
			NSPrivacyAccessedAPITypes: [
				{
					NSPrivacyAccessedAPIType: "NSPrivacyAccessedAPICategoryFileTimestamp",
					NSPrivacyAccessedAPITypeReasons: ["C617.1"],
				},
			],
		}),
	);
}

/** What the app is allowed to do, as it is in a store: notifications come from Apple's real service. */
export function storeEntitlements(
	entitlements: Record<string, unknown>,
	id: string,
	team?: string,
): Record<string, unknown> {
	const text = JSON.stringify(entitlements)
		.replaceAll(/\$\((AppIdentifierPrefix|TeamIdentifierPrefix)\)/g, team ? `${team}.` : "")
		.replaceAll(/\$\((CFBundleIdentifier|PRODUCT_BUNDLE_IDENTIFIER)\)/g, id);
	return {
		...JSON.parse(text),
		...("aps-environment" in entitlements && { "aps-environment": "production" }),
		...(team && {
			"application-identifier": `${team}.${id}`,
			"com.apple.developer.team-identifier": team,
		}),
	};
}

/** What an app needs a text for, by what its program uses. Apple looks at the same. */
const TEXTS: Record<string, string> = {
	AVCaptureDevice: "NSCameraUsageDescription",
	AVAudioRecorder: "NSMicrophoneUsageDescription",
	CLLocationManager: "NSLocationWhenInUseUsageDescription",
	PHPhotoLibrary: "NSPhotoLibraryUsageDescription",
	LAContext: "NSFaceIDUsageDescription",
	CNContactStore: "NSContactsUsageDescription",
	EKEventStore: "NSCalendarsFullAccessUsageDescription",
	CBCentralManager: "NSBluetoothAlwaysUsageDescription",
	CMMotionActivityManager: "NSMotionUsageDescription",
	SFSpeechRecognizer: "NSSpeechRecognitionUsageDescription",
	ATTrackingManager: "NSUserTrackingUsageDescription",
};

/** What Apple wants a reason for, as a program names it. */
const REASONS: Record<string, RegExp> = {
	UserDefaults: /^_OBJC_CLASS_\$_NSUserDefaults$/,
	FileTimestamp:
		/^_(f?stat|lstat|fstatat|f?getattrlist(at|bulk)?|NSFile(Creation|Modification)Date|NSURL(Creation|ContentModification)DateKey)$/,
	SystemBootTime: /^_mach_absolute_time$|^systemUptime$/,
	DiskSpace: /^_(f?statv?fs|NSFileSystem(Free)?Size|NSURLVolume(Available|Total)Capacity\w*)$/,
	ActiveKeyboards: /^activeInputModes$/,
};

/** The texts and reasons that are missing for what a program uses. */
export function missingFor(
	used: string[],
	info: Record<string, unknown>,
	privacy: Record<string, unknown>,
): string[] {
	const found: string[] = [];
	for (const [type, text] of Object.entries(TEXTS)) {
		if (used.includes(`_OBJC_CLASS_$_${type}`) && !String(info[text] ?? "").trim())
			found.push(`The app uses ${type}, so ios.infoPlist needs a text in ${text}`);
	}
	const given = (privacy.NSPrivacyAccessedAPITypes ?? []) as { NSPrivacyAccessedAPIType: string }[];
	for (const [name, pattern] of Object.entries(REASONS)) {
		const type = `NSPrivacyAccessedAPICategory${name}`;
		const names = used.filter((one) => pattern.test(one));
		if (names.length && !given.some((one) => one.NSPrivacyAccessedAPIType === type))
			found.push(
				`The app uses ${names.join(", ")}, so "privacyInfo" of the module that does needs a reason for ${type}`,
			);
	}
	return found;
}

/** What Apple would refuse in the app as it was built. */
function appProblems(app: string, symbols: string, config: ResolvedConfig, root: string): string[] {
	const found: string[] = [];
	const info = readPlist(path.join(app, "Info.plist"));
	const program = path.join(app, info.CFBundleExecutable);
	const bytes = fs.readFileSync(program);
	const has = (name: string) => bytes.includes(`\0${name}\0`);

	for (const bundle of [app, ...frameworksOf(app), ...extensionsOf(app)]) {
		const about = bundle === app ? info : readPlist(path.join(bundle, "Info.plist"));
		const file = path.join(bundle, about.CFBundleExecutable);
		const name = path.basename(bundle);
		const built = tool("vtool", ["-show-build", file]);
		if (
			tool("lipo", ["-archs", file]).trim() !== "arm64" ||
			!/platform IOS$|VERSION_MIN_IPHONEOS$/m.test(built)
		)
			found.push(`${name} is not only for real iPhones`);
		// The first is the oldest iOS. A library for a very old one has it under another name.
		const least = /^\s*(?:minos|version) (\S+)/m.exec(built)?.[1];
		if (Number.parseFloat(least ?? "") > Number.parseFloat(about.MinimumOSVersion))
			found.push(`${name} says it works from iOS ${about.MinimumOSVersion}, but needs ${least}`);
		if (tool("otool", ["-l", file]).includes("__LLVM")) found.push(`${name} has bitcode in it`);
	}
	found.push(
		...extensionProblems(
			info,
			extensionsOf(app).map((bundle) => ({
				name: path.basename(bundle),
				info: readPlist(path.join(bundle, "Info.plist")),
				frameworks: frameworksOf(bundle).length,
			})),
		),
	);

	// Apple raises it every year, in April.
	if (Number.parseInt(info.DTPlatformVersion, 10) < 26)
		found.push("Apple takes only apps that were built with Xcode 26 or newer");
	const icons = JSON.parse(tool("assetutil", ["-I", path.join(app, "Assets.car")])) as {
		AssetType?: string;
		PixelWidth?: number;
		Opaque?: boolean;
	}[];
	const icon = icons.filter((one) => one.AssetType === "Icon Image" && one.PixelWidth === 1024);
	if (!icon.length) found.push("The app has no icon of 1024 by 1024 pixels");
	if (icon.some((one) => !one.Opaque)) found.push("The icon has transparency");
	if (!info.UILaunchScreen && !info.UILaunchStoryboardName)
		found.push("The app has no launch screen");
	const turns =
		info["UISupportedInterfaceOrientations~ipad"] ?? info.UISupportedInterfaceOrientations;
	if (info.UIDeviceFamily?.includes(2) && !info.UIRequiresFullScreen && turns?.length !== 4)
		found.push("An app for the iPad has to support all four orientations");

	const manifest = path.join(app, "PrivacyInfo.xcprivacy");
	if (!fs.existsSync(manifest))
		found.push(
			"The app has no PrivacyInfo.xcprivacy. Add .sveltynx/ios/PrivacyInfo.xcprivacy in Xcode",
		);
	const used = tool("nm", ["-u", program])
		.split("\n")
		.map((line) => line.trim());
	used.push(...["systemUptime", "activeInputModes"].filter(has));
	found.push(...missingFor(used, info, fs.existsSync(manifest) ? readPlist(manifest) : {}));

	// Only their names lead to these classes, so nothing else would notice that one is gone.
	for (const { id, manifest } of findModules(root)) {
		for (const type of Object.values({ ...manifest.ios?.modules, ...manifest.ios?.elements })) {
			if (!has(`_TtC${id.length}${id}${type.length}${type}`) && !has(type))
				found.push(`The class ${type} of the module ${id} is not in the app`);
		}
	}
	const version = [info.CFBundleShortVersionString, info.CFBundleVersion].join(" ");
	if (version !== `${config.version} ${config.build}`)
		found.push(
			`The app says its version is ${version}. Is app.xcconfig still in the Xcode project?`,
		);
	const uuid = (file: string) => /UUID: (\S+)/.exec(tool("dwarfdump", ["--uuid", file]))?.[1];
	if (!fs.existsSync(symbols) || uuid(symbols) !== uuid(program))
		found.push("The symbols that make crash reports readable (dSYM) are missing");
	return found;
}

/** What is wrong with the signature of the app in an `.ipa`. */
function signatureProblems(
	ipa: string,
	folder: string,
	{ team }: AppleKey,
	wanted: Record<string, unknown>,
	extensions: Map<string, Record<string, unknown>> = new Map(),
): string[] {
	fs.rmSync(folder, { recursive: true, force: true });
	tool("ditto", ["-x", "-k", ipa, folder]);
	const app = inside(path.join(folder, "Payload")).find((file) => file.endsWith(".app"));
	if (!app) return ["There is no app in it"];
	tool("codesign", ["--verify", "--deep", "--strict", app]);
	const found: string[] = [];
	// codesign writes this to the other output.
	const { stderr } = spawnSync("codesign", ["-dvv", app], { encoding: "utf8" });
	if (!/^Authority=(Apple|iPhone) Distribution/m.test(stderr))
		found.push("It is not signed for the App Store");
	if (!stderr.includes(`TeamIdentifier=${team}\n`)) found.push("It is signed by another team");
	const file = path.join(folder, "entitlements.plist");
	const check = (bundle: string, want: Record<string, unknown>, what: string) => {
		fs.writeFileSync(file, tool("codesign", ["-d", "--entitlements", "-", "--xml", bundle]));
		const given = readPlist(file);
		for (const name of Object.keys(want)) {
			if (!(name in given))
				found.push(`${what} lost ${name}. Turn that on for its id at developer.apple.com`);
		}
		if ("aps-environment" in want && given["aps-environment"] !== "production")
			found.push(`${what}'s notifications would come from Apple's service for development`);
	};
	check(app, wanted, "It");
	for (const [name, want] of extensions) {
		const bundle = path.join(app, "PlugIns", name);
		if (!fs.existsSync(bundle)) found.push(`The extension ${name} is missing`);
		else check(bundle, want, `The extension ${name}`);
	}
	fs.rmSync(folder, { recursive: true, force: true });
	return found;
}

/** Builds the app for real iPhones, and with a key signs it for the App Store. */
export function buildForAppStore(
	root: string,
	config: ResolvedConfig,
	{ key, upload }: { key: AppleKey | undefined; upload: boolean },
): void {
	const project = path.join(root, "ios", "App.xcodeproj");
	if (!fs.existsSync(project)) throw new Error(`There is no Xcode project in ${project}`);
	const folder = path.join(root, ".sveltynx", "ios");
	const archive = path.join(folder, "App.xcarchive");
	fs.rmSync(archive, { recursive: true, force: true });
	fs.mkdirSync(packages, { recursive: true });
	console.log("Building the app for real iPhones. This takes a few minutes");
	// Signed below instead. Here Xcode would sign it for development, which needs a phone that is
	// known to the account, and a new account has none.
	xcodebuild(folder, "archive", [
		"archive",
		...["-project", project, "-scheme", "App", "-configuration", "Release"],
		...["-destination", "generic/platform=iOS", "-archivePath", archive],
		...["-derivedDataPath", path.join(folder, "store")],
		...["-clonedSourcePackagesDirPath", packages],
		...["-quiet", "CODE_SIGNING_ALLOWED=NO"],
	]);

	const app = path.join(archive, "Products/Applications/App.app");
	repair(app);
	const found = appProblems(app, path.join(archive, "dSYMs/App.app.dSYM"), config, root);
	if (found.length)
		throw new Error(`Apple would refuse this app:\n${found.map((one) => `  ${one}`).join("\n")}`);

	// Without a certificate yet. The export takes what the app is allowed to do from this signature,
	// and puts the real one in its place.
	const id = bundleId(config.id);
	const entitlements = storeEntitlements(
		readPlist(path.join(folder, "App.entitlements")),
		id,
		key?.team,
	);
	const rights = path.join(folder, "Store.entitlements");
	fs.writeFileSync(rights, plistFile(entitlements));
	for (const library of inside(path.join(app, "Frameworks")))
		tool("codesign", ["--force", "--sign", "-", library]);
	// Each extension with what it is allowed to do, such as its App Group, before the app around it.
	const extensions = extensionsOf(app);
	const files = extensions.length ? entitlementsOfTargets(project) : new Map<string, string>();
	const wanted = new Map<string, Record<string, unknown>>();
	for (const extension of extensions) {
		const own = String(readPlist(path.join(extension, "Info.plist")).CFBundleIdentifier);
		const file = files.get(own);
		const given = storeEntitlements(
			file && fs.existsSync(file) ? readPlist(file) : {},
			own,
			key?.team,
		);
		wanted.set(path.basename(extension), given);
		const extensionRights = path.join(
			folder,
			`${path.basename(extension, ".appex")}.store.entitlements`,
		);
		fs.writeFileSync(extensionRights, plistFile(given));
		tool("codesign", ["--force", "--sign", "-", "--entitlements", extensionRights, extension]);
	}
	tool("codesign", ["--force", "--sign", "-", "--entitlements", rights, app]);

	const size = (file: string) =>
		(Number(tool("du", ["-sk", file]).split("\t")[0]) / 1000).toFixed(1);
	if (!key) {
		const plugins = extensions
			.map((one) => `\n  ${path.relative(root, one)}  ${size(one)} MB`)
			.join("");
		console.log(`
Built for real iPhones and checked, but not signed, so no phone and no store takes it:

  ${path.relative(root, app)}  ${size(app)} MB${plugins}
`);
		return;
	}

	const options = path.join(folder, "ExportOptions.plist");
	fs.writeFileSync(
		options,
		plistFile({
			method: "app-store-connect",
			destination: "export",
			signingStyle: "automatic",
			teamID: key.team,
			uploadSymbols: true,
			// Or Apple's number would not be the one in sveltynx.config.js.
			manageAppVersionAndBuildNumber: false,
		}),
	);
	const exported = path.join(folder, "export");
	fs.rmSync(exported, { recursive: true, force: true });
	xcodebuild(
		folder,
		"sign",
		[
			...["-exportArchive", "-archivePath", archive, "-exportPath", exported],
			...["-exportOptionsPlist", options, "-allowProvisioningUpdates"],
			...["-authenticationKeyPath", key.file, "-authenticationKeyID", key.id],
			...["-authenticationKeyIssuerID", key.issuer],
		],
		`\n\nDoes the key have the role Admin, and is ${id} under Identifiers at developer.apple.com?`,
	);
	const from = inside(exported).find((file) => file.endsWith(".ipa"));
	if (!from) throw new Error(`Xcode left no .ipa in ${exported}`);
	const wrong = signatureProblems(from, path.join(folder, "signed"), key, entitlements, wanted);
	if (wrong.length)
		throw new Error(`${from} is not right:\n${wrong.map((one) => `  ${one}`).join("\n")}`);

	const store = path.join(root, "store");
	privateFolder(store);
	const name = `${config.id}-${config.version}-${config.build}.ipa`;
	const again = fs.existsSync(path.join(store, name));
	fs.copyFileSync(from, path.join(store, name));
	console.log(`\nSigned and checked:\n\n  store/${name}  ${size(from)} MB, for the App Store\n`);
	if (again) {
		console.warn(
			`There was one with "build": ${config.build} already. Apple takes each number once for a version, so raise it if that one was uploaded\n`,
		);
	}
	if (!upload) return;
	const { status } = spawnSync(
		"xcrun",
		[
			...["altool", "--upload-app", "-f", path.join(store, name)],
			...["--api-key", key.id, "--api-issuer", key.issuer, "--p8-file-path", key.file],
		],
		{ stdio: "inherit" },
	);
	if (status !== 0) throw new Error("The upload failed. Apple's reason is above");
}
