import { afterAll, beforeAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncAndroid } from "../src/android.js";
import { MISSING_GOOGLE_MAPS_KEY, readConfig } from "../src/config.js";
import { syncIos } from "../src/ios.js";

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cli-maps-")));
const saved = {
	android: process.env.GOOGLE_MAPS_ANDROID_API_KEY,
	web: process.env.GOOGLE_MAPS_WEB_API_KEY,
};
beforeAll(() => {
	delete process.env.GOOGLE_MAPS_ANDROID_API_KEY;
	delete process.env.GOOGLE_MAPS_WEB_API_KEY;
});
afterAll(() => {
	fs.rmSync(root, { recursive: true });
	if (saved.android !== undefined) process.env.GOOGLE_MAPS_ANDROID_API_KEY = saved.android;
	if (saved.web !== undefined) process.env.GOOGLE_MAPS_WEB_API_KEY = saved.web;
});

/** An app with `@sveltynx/maps`, and `maps` in its config as given. */
function app(maps: string, withMaps = true): string {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	const files: Record<string, unknown> = {
		"sveltynx.config.js": `export default { name: "Maps", id: "com.example.maps", maps: ${maps} }`,
		"package.json": { dependencies: withMaps ? { "@sveltynx/maps": "1" } : {} },
		"node_modules/@sveltynx/maps/package.json": {
			name: "@sveltynx/maps",
			sveltynx: {
				android: "android",
				ios: {
					path: "ios",
					elements: { "native-map": "MapElement" },
					packages: [
						{
							url: "https://github.com/maplibre/maplibre-gl-native-distribution.git",
							version: "7.0.0",
							products: ["MapLibre"],
							when: "maps.ios=maplibre",
							define: "SVELTYNX_MAPLIBRE",
						},
					],
				},
			},
		},
		"node_modules/@sveltynx/maps/ios/MapElement.swift": "",
	};
	for (const [file, content] of Object.entries(files)) {
		const to = path.join(folder, file);
		fs.mkdirSync(path.dirname(to), { recursive: true });
		fs.writeFileSync(to, typeof content === "string" ? content : JSON.stringify(content));
	}
	return folder;
}

test("Google's map on Android and Apple's on iOS, unless the app chooses", async () => {
	const config = await readConfig(app("{}"));
	expect([config.maps.android, config.maps.ios, config.maps.web]).toEqual([
		"google",
		"apple",
		"maplibre",
	]);
	expect(config.maps.userLocation).toBe(false);
});

test("refuses a map it does not know", async () => {
	await expect(readConfig(app(`{ ios: "google" }`))).rejects.toThrow(
		'sveltynx.config.js has to be "apple" or "maplibre"',
	);
});

test("Google's map on Android needs a key", async () => {
	const folder = app("{}");
	const config = await readConfig(folder);
	expect(() => syncAndroid(folder, config)).toThrow(MISSING_GOOGLE_MAPS_KEY);
});

test("the key comes from the config or the environment, and only to apps with a map", async () => {
	const withKey = app(`{ googleMapsApiKey: { android: "from-config" } }`);
	syncAndroid(withKey, await readConfig(withKey));
	const properties = fs.readFileSync(
		path.join(withKey, ".sveltynx/android/app.properties"),
		"utf8",
	);
	expect(properties).toContain("maps=google\n");
	expect(properties).toContain("googleMapsApiKey=from-config\n");

	process.env.GOOGLE_MAPS_ANDROID_API_KEY = "from-env";
	try {
		const fromEnv = app("{}");
		syncAndroid(fromEnv, await readConfig(fromEnv));
		expect(
			fs.readFileSync(path.join(fromEnv, ".sveltynx/android/app.properties"), "utf8"),
		).toContain("googleMapsApiKey=from-env\n");
		const without = app("{}", false);
		syncAndroid(without, await readConfig(without));
		expect(
			fs.readFileSync(path.join(without, ".sveltynx/android/app.properties"), "utf8"),
		).toContain("googleMapsApiKey=\n");
	} finally {
		delete process.env.GOOGLE_MAPS_ANDROID_API_KEY;
	}
});

test("MapLibre on Android needs no key", async () => {
	const folder = app(`{ android: "maplibre", userLocation: true }`);
	syncAndroid(folder, await readConfig(folder));
	const properties = fs.readFileSync(path.join(folder, ".sveltynx/android/app.properties"), "utf8");
	expect(properties).toContain("maps=maplibre\n");
	expect(properties).toContain("mapsUserLocation=true\n");
});

test("MapLibre's Swift package only when iOS chose it", async () => {
	const apple = app(`{ userLocation: "To find cafés near you" }`);
	syncIos(apple, await readConfig(apple));
	const ios = path.join(apple, ".sveltynx/ios");
	const appleSwift = fs.readFileSync(path.join(ios, "modules/Package.swift"), "utf8");
	expect(appleSwift).not.toContain("MapLibre");
	expect(appleSwift).not.toContain("SVELTYNX_MAPLIBRE");
	expect(fs.readFileSync(path.join(ios, "Info.plist"), "utf8")).toContain(
		"<key>NSLocationWhenInUseUsageDescription</key>\n\t<string>To find cafés near you</string>",
	);

	const maplibre = app(`{ ios: "maplibre" }`);
	syncIos(maplibre, await readConfig(maplibre));
	const swift = fs.readFileSync(path.join(maplibre, ".sveltynx/ios/modules/Package.swift"), "utf8");
	expect(swift).toContain('.product(name: "MapLibre", package: "maplibre-gl-native-distribution")');
	expect(swift).toContain('.define("SVELTYNX_MAPLIBRE")');
	expect(fs.readFileSync(path.join(maplibre, ".sveltynx/ios/Info.plist"), "utf8")).not.toContain(
		"NSLocationWhenInUseUsageDescription",
	);
});
