import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncAndroid } from "../src/android.js";
import { readConfig } from "../src/config.js";
import { syncIos } from "../src/ios.js";
import { findModules } from "../src/modules.js";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cli-modules-")));
afterAll(() => fs.rmSync(root, { recursive: true }));

/** Writes an app's folder from paths and their contents. */
function app(files: Record<string, unknown>): string {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	for (const [file, content] of Object.entries(files)) {
		const to = path.join(folder, file);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.writeFileSync(to, typeof content === "string" ? content : JSON.stringify(content));
	}
	return folder;
}

const camera = {
	android: "android",
	ios: {
		path: "ios",
		c: "native",
		modules: { Camera: "CameraModule" },
		elements: { "native-camera": "CameraElement" },
		frameworks: ["AVFoundation"],
		xcframeworks: ["ios/Engine.xcframework"],
		packages: [{ url: "https://example.com/zip.git", version: "1.2.0", products: ["Zip"] }],
		infoPlist: {
			NSCameraUsageDescription: "$(PRODUCT_NAME) takes pictures",
			UIBackgroundModes: ["fetch"],
		},
	},
};
const files = {
	"sveltynx.config.js": `export default { name: "Café", id: "com.example.cafe", ios: { infoPlist: { UIBackgroundModes: ["audio"] } } }`,
	"package.json": { dependencies: { shop: "1" }, devDependencies: { plain: "1" } },
	"node_modules/plain/package.json": { name: "plain", devDependencies: { hidden: "1" } },
	"node_modules/hidden/package.json": { name: "hidden", sveltynx: { android: "." } },
	// It is found through another package, and its exports hide its package.json.
	"node_modules/shop/package.json": { name: "shop", dependencies: { "@acme/camera": "1" } },
	"node_modules/@acme/camera/package.json": {
		name: "@acme/camera",
		exports: "./index.js",
		sveltynx: camera,
	},
	"node_modules/@acme/camera/ios/Camera.swift": "",
	"node_modules/@acme/camera/native/include/acme_camera_c.h": "",
	"node_modules/@acme/camera/ios/Engine.xcframework/Info.plist": "",
	"modules/own/package.json": { name: "own", sveltynx: { android: "android" } },
};

test("lets a module import the Swift of the packages it depends on", async () => {
	const folder = app({
		...files,
		"package.json": { dependencies: { "@acme/camera": "1" } },
		"modules/own/package.json": {
			name: "own",
			dependencies: { "@acme/camera": "1", plain: "1" },
			sveltynx: { ios: { path: "ios" } },
		},
	});
	syncIos(folder, await readConfig(folder));
	const swift = fs.readFileSync(path.join(folder, ".sveltynx/ios/modules/Package.swift"), "utf8");
	// The first is the target of the camera itself, the second what "own" depends on.
	expect(swift).toContain('\t\t\t\t"acme_camera",\n');
	expect(swift.slice(swift.lastIndexOf('name: "own"'))).toContain('"acme_camera"');
	expect(swift).not.toContain('"plain"');
});

test("finds the packages with native code", () => {
	const folder = app(files);
	expect(findModules(folder).map(({ id, folder: at }) => [id, path.relative(folder, at)])).toEqual([
		["acme_camera", "node_modules/@acme/camera"],
		["own", "modules/own"],
	]);
});

test("refuses two copies of one", () => {
	const folder = app({
		...files,
		"package.json": { dependencies: { shop: "1", "@acme/camera": "2" } },
		"node_modules/shop/node_modules/@acme/camera/package.json": {
			name: "@acme/camera",
			sveltynx: camera,
		},
	});
	expect(() => findModules(folder)).toThrow("two copies of @acme/camera");
});

test("hands them to Gradle", async () => {
	const folder = app(files);
	syncAndroid(folder, await readConfig(folder));
	expect(fs.readFileSync(path.join(folder, ".sveltynx/android/app.properties"), "utf8")).toContain(
		`modules=acme_camera=${folder}/node_modules/@acme/camera/android;own=${folder}/modules/own/android\n`,
	);
});

test("hands them to Xcode", async () => {
	const folder = app(files);
	syncIos(folder, await readConfig(folder));
	const ios = path.join(folder, ".sveltynx/ios");
	const info = fs.readFileSync(path.join(ios, "Info.plist"), "utf8");
	expect(info).toContain("<key>Camera</key>\n\t\t<string>acme_camera.CameraModule</string>");
	expect(info).toContain(
		"<key>native-camera</key>\n\t\t<string>acme_camera.CameraElement</string>",
	);
	expect(info).toContain("<string>Café takes pictures</string>");
	expect(info).toMatch(/<string>fetch<\/string>\s*<string>audio<\/string>/);
	const swift = fs.readFileSync(path.join(ios, "modules/Package.swift"), "utf8");
	expect(swift).toContain('.package(url: "https://example.com/zip.git", from: "1.2.0")');
	expect(swift).toContain('.product(name: "Zip", package: "zip")');
	expect(swift).toContain(
		'.package(url: "https://github.com/lynx-family/lynx-spm.git", from: "4.0.0")',
	);
	expect(swift).toContain('.product(name: "Lynx", package: "lynx-spm")');
	expect(swift).toContain('.linkedFramework("AVFoundation")');
	expect(swift).toContain('.target(name: "acme_camera_c", path: "Sources/acme_camera_c")');
	expect(swift).toContain('\t\t\t\t"acme_camera_c",\n');
	expect(swift).toContain('.binaryTarget(name: "Engine", path: "Binaries/Engine.xcframework")');
	expect(swift).toContain('\t\t\t\t"Engine",\n');
	expect(fs.existsSync(path.join(ios, "modules/Binaries/Engine.xcframework/Info.plist"))).toBe(
		true,
	);
	const sources = path.join(ios, "modules/Sources");
	expect(fs.existsSync(path.join(sources, "acme_camera/Camera.swift"))).toBe(true);
	expect(fs.existsSync(path.join(sources, "acme_camera_c/include/acme_camera_c.h"))).toBe(true);

	// One that the app does not use any more goes away.
	fs.writeFileSync(path.join(folder, "package.json"), "{}");
	syncIos(folder, await readConfig(folder));
	expect(fs.readdirSync(sources)).toEqual(["SveltynxModules"]);
	expect(fs.existsSync(path.join(folder, "node_modules/@acme/camera/ios/Camera.swift"))).toBe(true);
});
