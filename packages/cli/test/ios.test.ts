import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readConfig } from "../src/config.js";
import { blank, isOpaque, readPng, writePng } from "../src/image.js";
import { bundleId, syncIos } from "../src/ios.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cli-ios-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const configure = (config: string) => {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	fs.writeFileSync(path.join(folder, "sveltynx.config.js"), `export default ${config}`);
	return folder;
};
const read = (folder: string, file: string) =>
	fs.readFileSync(path.join(folder, ".sveltynx/ios", file), "utf8");

test("apple ids have no underscores", () => {
	expect(bundleId("com.example.my_app")).toBe("com.example.my-app");
});

test("hands the config to the Xcode project", async () => {
	const folder = configure(
		`{ name: "Ana's <café>", id: "com.example.my_cafe", scheme: "cafe", server: "https://cafe.example/", splash: { darkBackground: "#101010" } }`,
	);
	syncIos(folder, await readConfig(folder));
	expect(read(folder, "app.xcconfig")).toContain(
		"PRODUCT_BUNDLE_IDENTIFIER = com.example.my-cafe\n",
	);
	const info = read(folder, "Info.plist");
	expect(info).toContain("<string>Ana&#39;s &#60;café&#62;</string>");
	expect(info).toContain("<string>cafe</string>");
	expect(info).toContain("<string>https://cafe.example</string>");
	expect(read(folder, "App.entitlements")).toContain("applinks:cafe.example");
	expect(info).not.toContain("SveltynxAppStoreUrl");
	expect(read(folder, "Assets.xcassets/SveltynxSplash.colorset/Contents.json")).toContain('"0x10"');
	// A default icon is drawn when the config has none.
	expect(
		fs.statSync(path.join(folder, ".sveltynx/ios/Assets.xcassets/AppIcon.appiconset/icon.png"))
			.size,
	).toBeGreaterThan(100);
	expect(fs.lstatSync(path.join(folder, ".sveltynx/ios/package")).isSymbolicLink()).toBe(true);
	expect(fs.existsSync(path.join(folder, ".sveltynx/ios/package/Package.swift"))).toBe(true);
});

test("uses a development plist only in Debug, including in existing projects", async () => {
	const folder = configure(`{ name: "A", id: "a.b" }`);
	const project = path.join(folder, "ios/App.xcodeproj/project.pbxproj");
	fs.mkdirSync(path.dirname(project), { recursive: true });
	const template = fs.readFileSync(
		new URL("../../create/template/ios/App.xcodeproj/project.pbxproj", import.meta.url),
		"utf8",
	);
	fs.writeFileSync(project, template.replaceAll("Info.Debug.plist", "Info.plist"));
	syncIos(folder, await readConfig(folder));
	expect(fs.readFileSync(project, "utf8")).toBe(template);
	for (const key of ["sveltynx-dev", "NSLocalNetworkUsageDescription", "SveltynxNativePackages"]) {
		expect(read(folder, "Info.Debug.plist")).toContain(key);
		expect(read(folder, "Info.plist")).not.toContain(key);
	}
});

test("iOS knows the app by its name, including in existing projects and with extensions", async () => {
	const folder = configure(`{ name: "Ana/Bo $5", id: "a.b", sharing: { ios: {} } }`);
	const project = path.join(folder, "ios/App.xcodeproj/project.pbxproj");
	fs.mkdirSync(path.dirname(project), { recursive: true });
	const template = fs.readFileSync(
		new URL("../../create/template/ios/App.xcodeproj/project.pbxproj", import.meta.url),
		"utf8",
	);
	const named =
		/\t+EXECUTABLE_NAME = App;\n\t+PRODUCT_MODULE_NAME = App;\n(\t+PRODUCT_NAME = )"\$\(SVELTYNX_APP_NAME\)";\n\t+WRAPPER_NAME = App\.app;\n/g;
	// Only the target's two, as the extensions inherit the project's.
	expect(template.match(named)).toHaveLength(2);
	const old = template.replace(named, "$1App;\n");
	fs.writeFileSync(project, old);
	const config = await readConfig(folder);
	syncIos(folder, config);
	const updated = fs.readFileSync(project, "utf8");
	expect(updated.match(named)).toHaveLength(2);
	expect(updated.match(/WRAPPER_NAME/g)).toHaveLength(2);
	expect(updated).toContain("PRODUCT_NAME = SveltynxShare;");
	// Xcode reads "//" as a comment and "$" as a setting.
	expect(read(folder, "app.xcconfig")).toContain("SVELTYNX_APP_NAME = Ana-Bo $$5\n");
	expect(read(folder, "Info.plist")).toMatch(/<key>CFBundleName<\/key>\s*<string>Ana\/Bo \$5</);
	syncIos(folder, { ...config, sharing: { android: config.sharing.android } });
	expect(fs.readFileSync(project, "utf8")).toBe(template);

	// The config's own bundle name wins, and so does a name that the project already has.
	syncIos(folder, { ...config, ios: { ...config.ios, infoPlist: { CFBundleName: "Short" } } });
	expect(read(folder, "app.xcconfig")).toContain("SVELTYNX_APP_NAME = Short\n");
	const own = old.replaceAll("PRODUCT_NAME = App;", "PRODUCT_NAME = Mine;");
	fs.writeFileSync(project, own);
	syncIos(folder, { ...config, sharing: { android: config.sharing.android } });
	expect(fs.readFileSync(project, "utf8")).toBe(own);
});

test("an app with no server has no associated domains, and syncing twice changes nothing", async () => {
	const folder = configure(`{ name: "A", id: "a.b" }`);
	const config = await readConfig(folder);
	syncIos(folder, config);
	const file = path.join(folder, ".sveltynx/ios/Info.plist");
	const before = fs.statSync(file).mtimeMs;
	expect(read(folder, "App.entitlements")).not.toContain("associated-domains");
	syncIos(folder, config);
	expect(fs.statSync(file).mtimeMs).toBe(before);
});

test("tells iOS the app's languages", async () => {
	const without = configure(`{ name: "A", id: "a.b" }`);
	syncIos(without, await readConfig(without));
	expect(read(without, "Info.plist")).not.toContain("CFBundleLocalizations");
	const folder = configure(`{ name: "A", id: "a.b", languages: ["en", "ar"] }`);
	syncIos(folder, await readConfig(folder));
	expect(read(folder, "Info.plist")).toMatch(
		/<key>CFBundleLocalizations<\/key>\s*<array>\s*<string>en<\/string>\s*<string>ar<\/string>/,
	);
});

test("media settings go into Info.plist only when the app asks for them", async () => {
	const plain = configure(`{ name: "A", id: "a.b" }`);
	syncIos(plain, await readConfig(plain));
	expect(read(plain, "Info.plist")).not.toContain("NSMicrophoneUsageDescription");
	expect(read(plain, "Info.plist")).not.toContain("UIBackgroundModes");
	const recording = configure(
		`{ name: "Notes", id: "a.c", media: { recording: true, backgroundPlayback: true } }`,
	);
	syncIos(recording, await readConfig(recording));
	const info = read(recording, "Info.plist");
	expect(info).toContain("<string>Notes records sound with the microphone.</string>");
	expect(info).toContain("<string>audio</string>");
	const told = configure(`{ name: "A", id: "a.d", media: { recording: "For voice notes" } }`);
	syncIos(told, await readConfig(told));
	expect(read(told, "Info.plist")).toContain("<string>For voice notes</string>");
});

test("the privacy manifest joins the reasons of the library, the modules and the app", async () => {
	const type = "NSPrivacyAccessedAPICategoryFileTimestamp";
	const reasons = (...why: string[]) =>
		JSON.stringify({
			NSPrivacyAccessedAPITypes: [
				{ NSPrivacyAccessedAPIType: type, NSPrivacyAccessedAPITypeReasons: why },
			],
		});
	const folder = configure(
		`{ name: "A", id: "a.b", ios: { privacyInfo: { NSPrivacyTracking: true, ...${reasons("DDA9.1")} } } }`,
	);
	fs.mkdirSync(path.join(folder, "modules/files/ios"), { recursive: true });
	fs.writeFileSync(
		path.join(folder, "modules/files/package.json"),
		`{ "name": "files", "sveltynx": { "ios": { "path": "ios", "privacyInfo": ${reasons("C617.1", "3B52.1")} } } }`,
	);
	syncIos(folder, await readConfig(folder));
	const manifest = read(folder, "PrivacyInfo.xcprivacy");
	expect(manifest.split(type)).toHaveLength(2);
	for (const why of ["C617.1", "3B52.1", "DDA9.1"])
		expect(manifest.split(`<string>${why}</string>`)).toHaveLength(2);
	expect(manifest).toContain("NSPrivacyAccessedAPICategoryUserDefaults");
	expect(manifest).toMatch(/<key>NSPrivacyTracking<\/key>\s*<true\/>/);
});

test("puts an icon that can be seen through on its background", async () => {
	const folder = configure(`{ name: "A", id: "a.b", icon: "icon.png", iconBackground: "#0000ff" }`);
	// Red, at half.
	fs.writeFileSync(path.join(folder, "icon.png"), writePng(blank(8, 8, [255, 0, 0, 128])));
	syncIos(folder, await readConfig(folder));
	const set = path.join(folder, ".sveltynx/ios/Assets.xcassets/AppIcon.appiconset");
	const icon = readPng(path.join(set, "icon.png"));
	expect(icon.width).toBe(1024);
	expect(isOpaque(icon)).toBe(true);
	const middle = (512 * 1024 + 512) * 4;
	expect(
		[...icon.data.subarray(middle, middle + 3)].map((value) => Math.round(value / 10)),
	).toEqual([13, 0, 13]);
	// The dark look keeps the transparency, and the tinted one is gray.
	const dark = readPng(path.join(set, "icon-dark.png"));
	expect([...dark.data.subarray(middle, middle + 4)]).toEqual([255, 0, 0, 128]);
	const tinted = readPng(path.join(set, "icon-tinted.png"));
	expect([...tinted.data.subarray(middle, middle + 4)]).toEqual([255, 255, 255, 128]);
	const contents = JSON.parse(fs.readFileSync(path.join(set, "Contents.json"), "utf8"));
	expect(
		contents.images.map(
			(image: { appearances?: { value: string }[] }) => image.appearances?.[0]?.value,
		),
	).toEqual([undefined, "dark", "tinted"]);
});

test("lists static quick actions and alternate icons", async () => {
	const folder = configure(`{
		name: "A",
		id: "a.b",
		quickActions: {
			actions: [
				{ id: "search", title: "Search", icon: "search", params: { href: "/search", weight: 1.5 } },
				{ id: "new", title: "New", subtitle: "A note", icon: "symbol:square.and.pencil" },
				{ id: "star", title: "Star", icon: "star", params: { gone: null } },
			],
			icons: { star: "star.png" },
		},
		alternateAppIcons: [{ name: "Night", ios: "night.png" }],
	}`);
	fs.writeFileSync(path.join(folder, "star.png"), writePng(blank(64, 64, [0, 0, 0, 255])));
	fs.writeFileSync(path.join(folder, "night.png"), writePng(blank(64, 64, [0, 0, 64, 255])));
	syncIos(folder, await readConfig(folder));
	const info = read(folder, "Info.plist");
	expect(info).toContain("<string>UIApplicationShortcutIconTypeSearch</string>");
	expect(info).toContain(
		"<key>UIApplicationShortcutItemIconSymbolName</key>\n\t\t\t<string>square.and.pencil</string>",
	);
	expect(info).toContain(
		"<key>UIApplicationShortcutItemIconFile</key>\n\t\t\t<string>star</string>",
	);
	expect(info).toContain("<real>1.5</real>");
	expect(info).not.toContain("gone");
	expect(read(folder, "app.xcconfig")).toContain(
		"ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = AppIcon-Night\n",
	);
	const catalog = path.join(folder, ".sveltynx/ios/Assets.xcassets");
	expect(readPng(path.join(catalog, "AppIcon-Night.appiconset/icon.png")).width).toBe(1024);
	expect(readPng(path.join(catalog, "star.imageset/star@3x.png")).width).toBe(105);
	expect(fs.readFileSync(path.join(catalog, "star.imageset/Contents.json"), "utf8")).toContain(
		'"template"',
	);
});

test("tells the app when it has no scanner", async () => {
	const info = async (media: string) => {
		const folder = configure(`{ name: "A", id: "a.b"${media} }`);
		syncIos(folder, await readConfig(folder));
		return read(folder, "Info.plist");
	};
	expect(await info("")).not.toContain("SveltynxScanner");
	expect(await info(`, media: { scanner: { ios: false } }`)).toMatch(
		/<key>SveltynxScanner<\/key>\s*<false\/>/,
	);
});

test("adds and removes a configured iOS Share Extension", async () => {
	const folder = configure(`{ name: "Shares", id: "com.example.shares", sharing: { ios: {} } }`);
	const project = path.join(folder, "ios/App.xcodeproj/project.pbxproj");
	fs.mkdirSync(path.dirname(project), { recursive: true });
	const template = fs.readFileSync(
		new URL("../../create/template/ios/App.xcodeproj/project.pbxproj", import.meta.url),
		"utf8",
	);
	fs.writeFileSync(project, template);
	const config = await readConfig(folder);
	syncIos(folder, config);
	const generated = fs.readFileSync(project, "utf8");
	expect(generated).toContain("com.apple.product-type.app-extension");
	expect(generated).toContain("com.example.shares.expo-sharing-extension");
	expect(generated).toContain("Embed Share Extension");
	const rootId = /rootObject = ([A-F\d]+)/.exec(template)?.[1];
	expect(rootId).toBeDefined();
	expect(generated).toContain(`containerPortal = ${rootId};`);
	expect(read(folder, "Info.plist")).toContain("group.com.example.shares");
	expect(read(folder, "App.entitlements")).toContain("group.com.example.shares");
	expect(read(folder, "share/Share.entitlements")).toContain("group.com.example.shares");
	expect(read(folder, "share/Info.plist")).toContain("NSExtensionActivationSupportsText");
	expect(read(folder, "share/Info.plist")).toContain(
		"NSExtensionActivationSupportsWebURLWithMaxCount",
	);
	expect(read(folder, "share/ShareViewController.swift")).toContain("IncomingShare.json");
	syncIos(folder, config);
	expect(fs.readFileSync(project, "utf8")).toBe(generated);

	const ios = {
		appGroupId: "group.com.example.custom",
		extensionBundleIdentifier: "com.example.shares.custom",
		activationRule: { supportsImageWithMaxCount: 3 },
	};
	syncIos(folder, { ...config, sharing: { ...config.sharing, ios } });
	expect(read(folder, "share/Info.plist")).toContain(
		"NSExtensionActivationSupportsImageWithMaxCount",
	);
	expect(read(folder, "share/Info.plist")).not.toContain("NSExtensionActivationSupportsText");
	expect(read(folder, "App.entitlements")).toContain(ios.appGroupId);
	expect(fs.readFileSync(project, "utf8")).toContain(ios.extensionBundleIdentifier);

	syncIos(folder, { ...config, sharing: { android: config.sharing.android } });
	expect(fs.readFileSync(project, "utf8")).toBe(template);
	expect(read(folder, "App.entitlements")).not.toContain("application-groups");
	expect(fs.existsSync(path.join(folder, ".sveltynx/ios/share"))).toBe(false);
});

test("background location adds its background mode", async () => {
	const folder = configure(
		`{ name: "A", id: "a.b", location: { isIosBackgroundLocationEnabled: true } }`,
	);
	syncIos(folder, await readConfig(folder));
	expect(read(folder, "Info.plist")).toMatch(
		/<key>UIBackgroundModes<\/key>\s*<array>\s*<string>location<\/string>/,
	);
});
