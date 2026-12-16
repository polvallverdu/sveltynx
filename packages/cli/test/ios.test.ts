import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readConfig } from "../src/config.js";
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
	expect(read(folder, "Assets.xcassets/SveltynxSplash.colorset/Contents.json")).toContain('"0x10"');
	// A default icon is drawn when the config has none.
	expect(
		fs.statSync(path.join(folder, ".sveltynx/ios/Assets.xcassets/AppIcon.appiconset/icon.png"))
			.size,
	).toBeGreaterThan(100);
	expect(fs.lstatSync(path.join(folder, ".sveltynx/ios/package")).isSymbolicLink()).toBe(true);
	expect(fs.existsSync(path.join(folder, ".sveltynx/ios/package/Package.swift"))).toBe(true);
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
