import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { launcherManifest, QUEST_PROHIBITED_PERMISSIONS, syncAndroid } from "../src/android.js";
import { BANNER, tvBanner } from "../src/banner.js";
import { readConfig } from "../src/config.js";
import { blank, parseColor, readPng, writePng } from "../src/image.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-tv-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const configure = (config: string, files: Record<string, string | Buffer> = {}) => {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	fs.writeFileSync(path.join(folder, "sveltynx.config.js"), `export default ${config}`);
	for (const [name, content] of Object.entries(files)) {
		fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
		fs.writeFileSync(path.join(folder, name), content);
	}
	return folder;
};
const read = (folder: string, file: string) =>
	fs.readFileSync(path.join(folder, ".sveltynx/android", file), "utf8");
const properties = (folder: string) =>
	Object.fromEntries(
		read(folder, "app.properties")
			.trim()
			.split("\n")
			.map((line) => line.split("=") as [string, string]),
	);

test("TVs and headsets are off unless the config asks", async () => {
	const folder = configure(`{ name: "A", id: "a.b" }`);
	const config = await readConfig(folder);
	expect(config.android.tv).toBe(false);
	expect(config.android.headset).toBeUndefined();
	syncAndroid(folder, config);
	expect(properties(folder)).toMatchObject({ tv: "false", headsetWidth: "", headsetHeight: "" });
	expect(fs.existsSync(path.join(folder, ".sveltynx/android/res/drawable-xhdpi"))).toBe(false);
	expect(read(folder, "AndroidManifest.xml")).not.toContain("oculus");
});

// Java starts and compiles the program that draws the name, which a busy computer takes seconds for.
test("puts the app in the TV's launcher, with a banner made of the icon and the name", async () => {
	const folder = configure(`{ name: "Trails", id: "a.b", android: { tv: true } }`);
	const config = await readConfig(folder);
	expect(config.android.tv).toEqual({ banner: undefined });
	syncAndroid(folder, config);
	expect(properties(folder).tv).toBe("true");
	const banner = readPng(
		fs.readFileSync(path.join(folder, ".sveltynx/android/res/drawable-xhdpi/sveltynx_banner.png")),
	);
	expect([banner.width, banner.height]).toEqual([BANNER.width, BANNER.height]);
	// Turned off, the banner goes.
	syncAndroid(folder, { ...config, android: { ...config.android, tv: false } });
	expect(
		fs.existsSync(path.join(folder, ".sveltynx/android/res/drawable-xhdpi/sveltynx_banner.png")),
	).toBe(false);
}, 60_000);

test("takes the app's own banner", async () => {
	const red = writePng(blank(640, 360, [255, 0, 0, 255]));
	const folder = configure(`{ name: "A", id: "a.b", android: { tv: { banner: "tv.png" } } }`, {
		"tv.png": red,
	});
	const config = await readConfig(folder);
	expect(config.android.tv).toEqual({ banner: path.join(folder, "tv.png") });
	const image = tvBanner({
		banner: path.join(folder, "tv.png"),
		icon: blank(10, 10),
		name: "A",
		background: "#ffffff",
		java: "java",
	});
	expect([image.width, image.height]).toEqual([320, 180]);
	expect([...image.data.subarray(0, 4)]).toEqual([255, 0, 0, 255]);
	expect(
		readConfig(configure(`{ name: "A", id: "a.b", android: { tv: { banner: "none.png" } } }`)),
	).rejects.toThrow("android.tv.banner");
});

test("the banner has the icon without Java, and says so", () => {
	const warnings: string[] = [];
	const image = tvBanner({
		banner: undefined,
		icon: blank(100, 100, [0, 0, 255, 255]),
		name: "A",
		background: "#00ff00",
		java: path.join(root, "no-java"),
		warn: (message) => warnings.push(message),
	});
	expect(warnings[0]).toContain("android.tv.banner");
	// The color around, and the icon on the left.
	expect([...image.data.subarray(0, 4)]).toEqual(parseColor("#00ff00"));
	const middle = (90 * 320 + 50) * 4;
	expect([...image.data.subarray(middle, middle + 4)]).toEqual([0, 0, 255, 255]);
});

test("gives the window's first size on a headset", async () => {
	const folder = configure(`{ name: "A", id: "a.b", android: { headset: { width: 1280 } } }`);
	const config = await readConfig(folder);
	expect(config.android.headset).toEqual({ width: 1280, height: 640 });
	syncAndroid(folder, config);
	expect(properties(folder)).toMatchObject({ headsetWidth: "1280", headsetHeight: "640" });
	for (const wrong of ["{ width: 100 }", "{ height: 1.5 }", `{ width: "800" }`]) {
		expect(
			readConfig(configure(`{ name: "A", id: "a.b", android: { headset: ${wrong} } }`)),
		).rejects.toThrow("android.headset.");
	}
});

test("the build for Meta Quest follows Meta's manifest and leaves Google out", async () => {
	const folder = configure(
		`{ name: "A", id: "a.b", maps: { android: "google" }, android: { googleServicesFile: "google.json" } }`,
		{
			"google.json": JSON.stringify({
				project_info: { project_number: "1", project_id: "p" },
				client: [
					{
						client_info: {
							mobilesdk_app_id: "1:1:android:1",
							android_client_info: { package_name: "a.b" },
						},
						api_key: [{ current_key: "key" }],
					},
				],
			}),
		},
	);
	const config = await readConfig(folder);
	syncAndroid(folder, config, true);
	// No Firebase, and Meta's default size of the window, which is otherwise narrow.
	expect(properties(folder)).toMatchObject({ firebase: "false", headsetWidth: "1024" });
	expect(read(folder, "res/values/sveltynx_firebase.xml")).not.toContain("google_app_id");
	const manifest = read(folder, "AndroidManifest.xml");
	expect(manifest).toContain(`android:installLocation="auto"`);
	expect(manifest).toContain(
		`<uses-feature android:name="android.hardware.vr.headtracking" android:required="false" android:version="1" />`,
	);
	expect(manifest).toContain(`android:name="com.oculus.supportedDevices"`);
	expect(manifest).toContain(
		`<activity android:name="dev.sveltynx.SveltynxActivity" android:excludeFromRecents="true">`,
	);
	expect(manifest).toContain(
		`<uses-permission android:name="android.permission.READ_CONTACTS" tools:node="remove" />`,
	);
	expect(QUEST_PROHIBITED_PERMISSIONS).toContain("ACCESS_BACKGROUND_LOCATION");
	// The next build for phones has all of it again.
	syncAndroid(folder, config);
	expect(properties(folder).firebase).toBe("true");
	expect(read(folder, "AndroidManifest.xml")).not.toContain("oculus");
});

test("Meta's manifest goes with alternate icons too", async () => {
	const folder = configure(
		`{ name: "A", id: "a.b", alternateAppIcons: [{ name: "Dark", android: { foregroundImage: "dark.png" } }] }`,
		{ "dark.png": writePng(blank(432, 432, [0, 0, 0, 255])) },
	);
	const manifest = launcherManifest(await readConfig(folder), true);
	expect(manifest).toContain(
		`android:excludeFromRecents="true">\n\t\t\t<intent-filter tools:node="remove">`,
	);
	expect(manifest).toContain(`dev.sveltynx.AppIcon.Dark`);
});

test("asks an older Android project for what the build for Meta Quest needs", async () => {
	const folder = configure(`{ name: "A", id: "a.b" }`, {
		"android/app/build.gradle.kts": `android {\n\tdefaultConfig {\n\t\tminSdk = 24\n\t}\n}\n`,
	});
	const config = await readConfig(folder);
	// A build for phones needs neither.
	syncAndroid(folder, config);
	expect(() => syncAndroid(folder, config, true)).toThrow(
		/these lines[\s\S]*AndroidManifest.xml[\s\S]*sveltynx.quest/,
	);
	const template = fs.readFileSync(
		path.join(import.meta.dir, "../../create/template/android/app/build.gradle.kts"),
		"utf8",
	);
	fs.writeFileSync(path.join(folder, "android/app/build.gradle.kts"), template);
	syncAndroid(folder, config, true);
});
