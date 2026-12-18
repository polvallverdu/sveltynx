import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncAndroid } from "../src/android.js";
import { readConfig } from "../src/config.js";
import { syncIos } from "../src/ios.js";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cli-widgets-")));
afterAll(() => fs.rmSync(root, { recursive: true }));
const template = fs.readFileSync(
	new URL("../../create/template/ios/App.xcodeproj/project.pbxproj", import.meta.url),
	"utf8",
);

/** An app with an Xcode project, and with `@sveltynx/widgets` when `uses` says so. */
function app(config: string, uses = true): string {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	const files: Record<string, string> = {
		"sveltynx.config.js": `export default ${config}`,
		"package.json": JSON.stringify({ dependencies: uses ? { "@sveltynx/widgets": "1" } : {} }),
		"ios/App.xcodeproj/project.pbxproj": template,
		"node_modules/@sveltynx/widgets/package.json": JSON.stringify({
			name: "@sveltynx/widgets",
			sveltynx: { android: "android", ios: { path: "ios", modules: { Widgets: "WidgetsModule" } } },
		}),
		"node_modules/@sveltynx/widgets/ios/Shared/Template.swift": "enum SveltynxTemplate {}\n",
		"node_modules/@sveltynx/widgets/extension/Widgets.swift": "struct SveltynxLiveActivity {}\n",
	};
	for (const [file, content] of Object.entries(files)) {
		const to = path.join(folder, file);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.writeFileSync(to, content);
	}
	return folder;
}
const read = (folder: string, file: string) => fs.readFileSync(path.join(folder, file), "utf8");
const orders = `{ name: "Orders", displayName: "Your order", description: "Where it is", supportedFamilies: ["systemSmall", "accessoryInline"] }`;

test("has defaults, and refuses what Apple and Android would", async () => {
	const config = await readConfig(
		app(`{ name: "A", id: "com.example.my_app", widgets: { widgets: [{ name: "Today" }] } }`),
	);
	expect(config.widgets.groupIdentifier).toBe("group.com.example.my-app");
	expect(config.widgets.bundleIdentifier).toBe("com.example.my-app.widgets");
	expect(config.widgets.widgets[0]).toEqual({
		name: "Today",
		displayName: "Today",
		description: "",
		supportedFamilies: ["systemSmall", "systemMedium", "systemLarge"],
		contentMarginsDisabled: false,
		android: {},
	});
	for (const [widgets, message] of [
		[`{ widgets: [{ name: "My widget" }] }`, /not a widget name/],
		[`{ widgets: [{ name: "A" }, { name: "A" }] }`, /two widgets/],
		[`{ widgets: [{ name: "A", supportedFamilies: ["huge"] }] }`, /is not one of/],
		[`{ groupIdentifier: "com.example" }`, /app group/],
		[`{ bundleIdentifier: "com.other.widgets" }`, /must start with com.example.a./],
	] as const) {
		expect(
			readConfig(app(`{ name: "A", id: "com.example.a", widgets: ${widgets} }`)),
		).rejects.toThrow(message);
	}
});

test("gives Gradle the widgets that Android has", async () => {
	const folder = app(
		`{ name: "A", id: "com.example.a", widgets: { widgets: [${orders}, { name: "Lock", supportedFamilies: ["accessoryCircular"] }, { name: "Ios", android: false }] } }`,
	);
	syncAndroid(folder, await readConfig(folder));
	const line = read(folder, ".sveltynx/android/app.properties")
		.split("\n")
		.find((one) => one.startsWith("widgets="));
	const widgets = JSON.parse(line?.slice("widgets=".length).replaceAll("\\\\", "\\") ?? "[]");
	expect(widgets.map((one: { name: string }) => one.name)).toEqual(["Orders"]);
	expect(widgets[0].displayName).toBe("Your order");
});

test("adds a widget extension to an app that uses the package, and removes it again", async () => {
	const folder = app(
		`{ name: "Shop", id: "com.example.shop", widgets: { enablePushNotifications: true, frequentUpdates: true, widgets: [${orders}] } }`,
	);
	const config = await readConfig(folder);
	syncIos(folder, config);
	const project = read(folder, "ios/App.xcodeproj/project.pbxproj");
	expect(project).toContain("SveltynxWidgets.appex");
	expect(project).toContain('PRODUCT_BUNDLE_IDENTIFIER = "com.example.shop.widgets"');
	expect(project).toContain("IPHONEOS_DEPLOYMENT_TARGET = 16.1");
	expect(project).toContain("Embed Widget Extension");
	const info = read(folder, ".sveltynx/ios/Info.plist");
	expect(info).toMatch(/<key>NSSupportsLiveActivities<\/key>\s*<true\/>/);
	expect(info).toMatch(/<key>NSSupportsLiveActivitiesFrequentUpdates<\/key>\s*<true\/>/);
	expect(info).toMatch(
		/<key>SveltynxWidgetsAppGroup<\/key>\s*<string>group.com.example.shop<\/string>/,
	);
	const entitlements = read(folder, ".sveltynx/ios/App.entitlements");
	expect(entitlements).toContain("group.com.example.shop");
	expect(entitlements).toMatch(/<key>aps-environment<\/key>\s*<string>development<\/string>/);
	expect(read(folder, ".sveltynx/ios/widgets/Widgets.entitlements")).toContain(
		"group.com.example.shop",
	);
	expect(read(folder, ".sveltynx/ios/widgets/Info.plist")).toContain(
		"com.apple.widgetkit-extension",
	);
	const swift = read(folder, ".sveltynx/ios/widgets/Widgets.swift");
	expect(swift).toContain("enum SveltynxTemplate {}");
	expect(swift).toContain("struct SveltynxLiveActivity {}");
	expect(swift).toContain('StaticConfiguration(kind: "Orders"');
	expect(swift).toContain(".supportedFamilies([.systemSmall, .accessoryInline])");
	expect(swift).toContain('.configurationDisplayName("Your order")');
	expect(swift).toMatch(/SveltynxWidget_Orders\(\)\n\t\tSveltynxLiveActivity\(\)/);

	// Syncing again changes nothing, also with the share extension beside it.
	syncIos(folder, config);
	expect(read(folder, "ios/App.xcodeproj/project.pbxproj")).toBe(project);
	const both = {
		...config,
		sharing: {
			...config.sharing,
			ios: {
				appGroupId: "group.com.example.shop",
				extensionBundleIdentifier: "com.example.shop.share",
				activationRule: "TRUEPREDICATE",
			},
		},
	};
	syncIos(folder, both);
	const withShare = read(folder, "ios/App.xcodeproj/project.pbxproj");
	expect(withShare).toContain("SveltynxShare.appex");
	expect(withShare).toContain("SveltynxWidgets.appex");
	syncIos(folder, both);
	expect(read(folder, "ios/App.xcodeproj/project.pbxproj")).toBe(withShare);

	// Without the package, the project is as it was.
	fs.writeFileSync(path.join(folder, "package.json"), "{}");
	syncIos(folder, config);
	expect(read(folder, "ios/App.xcodeproj/project.pbxproj")).toBe(template);
	expect(fs.existsSync(path.join(folder, ".sveltynx/ios/widgets"))).toBe(false);
	expect(read(folder, ".sveltynx/ios/Info.plist")).not.toContain("NSSupportsLiveActivities");
});
