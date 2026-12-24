import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ResolvedConfig } from "../src/config.js";
import {
	appleProblems,
	checkAppStore,
	entitlementsByTarget,
	extensionProblems,
	findAppleKey,
	missingFor,
	storeEntitlements,
} from "../src/ios-store.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-app-store-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const config = {
	id: "dev.cafe.app",
	version: "1.2.0",
	build: 3,
	server: "https://cafe.dev",
	ios: { infoPlist: {}, entitlements: {}, privacyInfo: {} },
} as unknown as ResolvedConfig;

test("finds what Apple would refuse before the build", () => {
	expect(appleProblems(config)).toEqual([]);
	expect(appleProblems({ ...config, server: "", version: "2" })).toEqual([]);
	expect(appleProblems({ ...config, id: "com.example.app" })[0]).toContain("com.example");
	expect(appleProblems({ ...config, version: "1.2.0-beta" })[0]).toContain("three numbers");
	expect(appleProblems({ ...config, build: 0 })[0]).toContain("whole number");
	expect(appleProblems({ ...config, server: "http://cafe.dev" })[0]).toContain("https");
	const ios = { ...config.ios, infoPlist: { NSCameraUsageDescription: " " } };
	expect(appleProblems({ ...config, ios })[0]).toContain("NSCameraUsageDescription is empty");
});

test("without a key it says what to get, and keeps git out of the folder for it", () => {
	expect(findAppleKey(root, {})).toBeUndefined();
	expect(() => checkAppStore(root, config)).toThrow("App Store Connect");
	expect(fs.readFileSync(path.join(root, "credentials/.gitignore"), "utf8")).toBe("*\n");
});

test("finds the key of the project, and one from the environment first", () => {
	const p8 = path.join(root, "credentials/AuthKey_A.p8");
	const about = { team: "A1B2C3D4E5", key: "AuthKey_A.p8", keyId: "A", issuer: "me" };
	const write = (value: unknown) =>
		fs.writeFileSync(path.join(root, "credentials/ios.json"), JSON.stringify(value));
	write(about);
	expect(() => findAppleKey(root, {})).toThrow("is not there");
	fs.writeFileSync(p8, "secret");
	expect(findAppleKey(root, {})).toEqual({ team: "A1B2C3D4E5", file: p8, id: "A", issuer: "me" });
	const env = {
		SVELTYNX_APPLE_TEAM: "Z1B2C3D4E5",
		SVELTYNX_APPLE_KEY: p8,
		SVELTYNX_APPLE_KEY_ID: "Z",
	};
	expect(() => findAppleKey(root, env)).toThrow("SVELTYNX_APPLE_KEY_ISSUER");
	expect(findAppleKey(root, { ...env, SVELTYNX_APPLE_KEY_ISSUER: "you" })?.id).toBe("Z");
	write({ ...about, team: "My company" });
	expect(() => findAppleKey(root, {})).toThrow("team id");
	write({ ...about, issuer: undefined });
	expect(() => findAppleKey(root, {})).toThrow("issuer");
});

test("a store build gets notifications from Apple's real service", () => {
	const given = {
		"aps-environment": "development",
		"keychain-access-groups": ["$(AppIdentifierPrefix)$(CFBundleIdentifier)"],
	};
	expect(storeEntitlements(given, "dev.cafe.app", "A1B2C3D4E5")).toEqual({
		"aps-environment": "production",
		"keychain-access-groups": ["A1B2C3D4E5.dev.cafe.app"],
		"application-identifier": "A1B2C3D4E5.dev.cafe.app",
		"com.apple.developer.team-identifier": "A1B2C3D4E5",
	});
	expect(storeEntitlements({}, "dev.cafe.app")).toEqual({});
});

test("finds missing texts and reasons by what the app uses", () => {
	const used = ["_OBJC_CLASS_$_CLLocationManager", "_fstat", "_NSURLVolumeTotalCapacityKey"];
	const found = missingFor(used, {}, {});
	expect(found).toHaveLength(3);
	expect(found[0]).toContain("NSLocationWhenInUseUsageDescription");
	expect(found[1]).toContain("NSPrivacyAccessedAPICategoryFileTimestamp");
	expect(found[2]).toContain("NSPrivacyAccessedAPICategoryDiskSpace");
	const reasons = ["FileTimestamp", "DiskSpace"].map((name) => ({
		NSPrivacyAccessedAPIType: `NSPrivacyAccessedAPICategory${name}`,
	}));
	expect(
		missingFor(
			used,
			{ NSLocationWhenInUseUsageDescription: "To find a café" },
			{ NSPrivacyAccessedAPITypes: reasons },
		),
	).toEqual([]);
});

test("the Xcode projects take the privacy manifest", () => {
	const folder = path.resolve(import.meta.dir, "../../..");
	for (const app of [
		"packages/create/template",
		"examples/gallery",
		"examples/notes",
		"examples/native",
	]) {
		const project = path.join(folder, app, "ios/App.xcodeproj/project.pbxproj");
		expect(fs.readFileSync(project, "utf8")).toContain("PrivacyInfo.xcprivacy in Resources");
	}
});

test("only --store takes --unsigned and --upload", () => {
	if (process.platform !== "darwin") return;
	fs.writeFileSync(
		path.join(root, "sveltynx.config.js"),
		`export default { name: "A", id: "dev.cafe.app" }`,
	);
	fs.mkdirSync(path.join(root, "node_modules/$app"), { recursive: true });
	fs.writeFileSync(path.join(root, "node_modules/$app/tsconfig.json"), "{}");
	const cli = path.resolve(import.meta.dir, "../src/cli.ts");
	const { stderr } = spawnSync(process.execPath, [cli, "ios", "--upload"], {
		cwd: root,
		encoding: "utf8",
	});
	expect(stderr).toContain("go with --store");
});

test("finds what Apple refuses in an app's extensions", () => {
	const app = {
		CFBundleIdentifier: "dev.cafe.app",
		CFBundleShortVersionString: "1.2.0",
		CFBundleVersion: "3",
	};
	const good = { ...app, CFBundleIdentifier: "dev.cafe.app.widgets" };
	expect(extensionProblems(app, [{ name: "W.appex", info: good, frameworks: 0 }])).toEqual([]);
	const found = extensionProblems(app, [
		{
			name: "W.appex",
			info: { ...good, CFBundleIdentifier: "dev.other.widgets", CFBundleVersion: "2" },
			frameworks: 1,
		},
	]);
	expect(found).toHaveLength(3);
	expect(found[0]).toContain("has to start with dev.cafe.app.");
	expect(found[1]).toContain("CFBundleVersion 2, and the app 3");
	expect(found[2]).toContain("frameworks");
});

test("knows the entitlements of each target by the id it builds", () => {
	const found = entitlementsByTarget([
		{
			buildSettings: {
				PRODUCT_BUNDLE_IDENTIFIER: "dev.cafe.app",
				CODE_SIGN_ENTITLEMENTS: "../.sveltynx/ios/App.entitlements",
				SRCROOT: "/a/ios",
			},
		},
		{
			buildSettings: {
				PRODUCT_BUNDLE_IDENTIFIER: "dev.cafe.app.widgets",
				CODE_SIGN_ENTITLEMENTS: "../.sveltynx/ios/widgets/Widgets.entitlements",
				SRCROOT: "/a/ios",
			},
		},
		{ buildSettings: { PRODUCT_BUNDLE_IDENTIFIER: "dev.cafe.app.plain" } },
	]);
	expect([...found]).toEqual([
		["dev.cafe.app", "/a/.sveltynx/ios/App.entitlements"],
		["dev.cafe.app.widgets", "/a/.sveltynx/ios/widgets/Widgets.entitlements"],
	]);
});
