import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shortcutsXml, syncAndroid } from "../src/android.js";
import { readConfig } from "../src/config.js";
import { blank, readPng, writePng } from "../src/image.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cli-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const configure = (config: string) => {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	fs.writeFileSync(path.join(folder, "sveltynx.config.js"), `export default ${config}`);
	return folder;
};
const read = (folder: string, file: string) =>
	fs.readFileSync(path.join(folder, ".sveltynx/android", file), "utf8");

test("hands the config to the Android project", async () => {
	const folder = configure(
		`{ name: "Ana's café", id: "com.example.cafe", server: "https://cafe.example/", splash: { darkBackground: "#101010" } }`,
	);
	syncAndroid(folder, await readConfig(folder));
	const properties = read(folder, "app.properties");
	expect(properties).toContain("name=Ana's caf\\u00e9\n");
	expect(properties).toContain("server=https://cafe.example\n");
	expect(properties).toContain("host=cafe.example\n");
	expect(read(folder, "res/values/sveltynx_name.xml")).toContain("Ana&#39;s café");
	expect(read(folder, "res/values-night/sveltynx.xml")).toContain("#101010");
	expect(read(folder, "res/values/sveltynx_store.xml")).toContain(
		`name="sveltynx_play_store_url" translatable="false"></string>`,
	);
});

test("hands the store's address to the app", async () => {
	const url = "https://play.google.com/store/apps/details?id=com.example.cafe&hl=en";
	const folder = configure(
		`{ name: "A", id: "com.example.cafe", android: { playStoreUrl: "${url}" } }`,
	);
	syncAndroid(folder, await readConfig(folder));
	expect(read(folder, "res/values/sveltynx_store.xml")).toContain(`>${url.replace("&", "&#38;")}<`);
	expect(read(folder, "res/raw/sveltynx_keep.xml")).toContain(
		`tools:keep="@string/sveltynx_play_store_url"`,
	);
	expect(
		readConfig(configure(`{ name: "A", id: "a.b", android: { playStoreUrl: "cafe" } }`)),
	).rejects.toThrow("android.playStoreUrl");
});

test("tells Android the app's languages", async () => {
	const folder = configure(`{ name: "A", id: "a.b", languages: ["en", "pt-br"] }`);
	const config = await readConfig(folder);
	syncAndroid(folder, config);
	const file = "res/xml/sveltynx_languages.xml";
	expect(read(folder, file)).toContain(
		`\t<locale android:name="en" />\n\t<locale android:name="pt-BR" />`,
	);
	syncAndroid(folder, { ...config, languages: [] });
	expect(() => read(folder, file)).toThrow();
	expect(readConfig(configure(`{ name: "A", id: "a.b", languages: ["en_US"] }`))).rejects.toThrow(
		'"en_US"',
	);
});

test("says what is wrong with a config", async () => {
	expect(readConfig(configure(`{ name: "A", id: "cafe" }`))).rejects.toThrow("is not an app id");
	expect(readConfig(configure(`{ name: "A", id: "a.b", icon: "x.png" }`))).rejects.toThrow("x.png");
	expect(readConfig(configure(`{ name: "A", id: "a.b", iconBackground: "red" }`))).rejects.toThrow(
		"iconBackground",
	);
});

test("gives Firebase its project, if it is of this app", async () => {
	const app = (id: string, name: string) => ({
		client_info: { mobilesdk_app_id: name, android_client_info: { package_name: id } },
		api_key: [{ current_key: "key" }],
	});
	const google = { project_info: { project_number: "12", project_id: "cafe" } };
	const write = (folder: string, ...client: object[]) =>
		fs.writeFileSync(path.join(folder, "google.json"), JSON.stringify({ ...google, client }));

	const folder = configure(
		`{ name: "A", id: "dev.cafe", android: { googleServicesFile: "google.json" } }`,
	);
	expect(readConfig(folder)).rejects.toThrow("google.json");
	write(folder, app("dev.other", "1:other"), app("dev.cafe", "1:cafe"));
	const config = await readConfig(folder);
	syncAndroid(folder, config);
	expect(read(folder, "app.properties")).toContain("firebase=true\n");
	const values = read(folder, "res/values/sveltynx_firebase.xml");
	expect(values).toContain(`<string name="google_app_id" translatable="false">1:cafe</string>`);
	expect(values).toContain(`name="gcm_defaultSenderId" translatable="false">12<`);
	expect(values).not.toContain("google_storage_bucket");

	write(folder, app("dev.other", "1:other"));
	expect(() => syncAndroid(folder, config)).toThrow('for dev.other, not for "dev.cafe"');
});

test("tells the camera's package which scanner to build", async () => {
	const scanner = async (media: string) => {
		const folder = configure(`{ name: "A", id: "a.b"${media} }`);
		syncAndroid(folder, await readConfig(folder));
		return read(folder, "app.properties").match(/^scanner=(.*)$/m)?.[1];
	};
	expect(await scanner("")).toBe("zxing");
	expect(await scanner(`, media: { scanner: { android: "google" } }`)).toBe("google");
	expect(await scanner(`, media: { scanner: { android: false } }`)).toBe("none");
	expect(await scanner(`, media: { scanner: false }`)).toBe("none");
	expect(
		readConfig(configure(`{ name: "A", id: "a.b", media: { scanner: { ios: "zxing" } } }`)),
	).rejects.toThrow(/media.scanner.ios in .* has to be one of "apple", false/);
});

test("tells the sensors package whether to build with Google Play services", async () => {
	const flag = async (sensors: string) => {
		const folder = configure(`{ name: "A", id: "a.b"${sensors} }`);
		syncAndroid(folder, await readConfig(folder));
		return read(folder, "app.properties").match(/^pedometerPlayServices=(.*)$/m)?.[1];
	};
	expect(await flag("")).toBe("false");
	expect(await flag(`, sensors: { pedometerPlayServicesEnabled: true }`)).toBe("true");
});

test("tells the location package whether to build with Google Play services", async () => {
	const flag = async (location: string) => {
		const folder = configure(`{ name: "A", id: "a.b"${location} }`);
		syncAndroid(folder, await readConfig(folder));
		return read(folder, "app.properties").match(/^motionActivityPlayServices=(.*)$/m)?.[1];
	};
	expect(await flag("")).toBe("false");
	expect(await flag(`, location: { motionActivityPlayServicesEnabled: true }`)).toBe("true");
});

test("tells the sharing package what other apps can share with the app", async () => {
	const shares = async (sharing: string) => {
		const folder = configure(`{ name: "A", id: "a.b"${sharing} }`);
		syncAndroid(folder, await readConfig(folder));
		const properties = read(folder, "app.properties");
		return [/^shareSingle=(.*)$/m, /^shareMultiple=(.*)$/m].map(
			(key) => properties.match(key)?.[1],
		);
	};
	expect(await shares("")).toEqual(["", ""]);
	expect(
		await shares(
			`, sharing: { android: { singleShareMimeTypes: ["text/plain", "image/*"], multipleShareMimeTypes: ["image/*"] } }`,
		),
	).toEqual(["text/plain,image/*", "image/*"]);
	expect(
		readConfig(
			configure(
				`{ name: "A", id: "a.b", sharing: { android: { singleShareMimeTypes: ["text"] } } }`,
			),
		),
	).rejects.toThrow(/"text" in sharing.android.singleShareMimeTypes/);
});

test("adds what Android takes only from the app's manifest, once", async () => {
	const folder = configure(`{ name: "A", id: "a.b" }`);
	const file = path.join(folder, "android/app/src/main/AndroidManifest.xml");
	const old = fs
		.readFileSync(
			path.join(import.meta.dir, "../../create/template/android/app/src/main/AndroidManifest.xml"),
			"utf8",
		)
		.replace(/\n\t\tandroid:localeConfig="[^"]*"/, "")
		.replace("|locale|layoutDirection|navigation|touchscreen|colorMode", "");
	expect(old).not.toContain("localeConfig");
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, old);
	syncAndroid(folder, await readConfig(folder));
	const now = fs.readFileSync(file, "utf8");
	expect(now).toContain(`<application\n\t\tandroid:localeConfig="@xml/sveltynx_languages"\n`);
	expect(now).toContain('|density|locale|layoutDirection|navigation|touchscreen|colorMode"');
	syncAndroid(folder, await readConfig(folder));
	expect(fs.readFileSync(file, "utf8")).toBe(now);
});

test("tells the location package whether to follow the place while the app is closed", async () => {
	const flags = async (location: string) => {
		const folder = configure(`{ name: "A", id: "a.b"${location} }`);
		syncAndroid(folder, await readConfig(folder));
		const properties = read(folder, "app.properties");
		return [/^backgroundLocation=(.*)$/m, /^locationService=(.*)$/m].map(
			(line) => properties.match(line)?.[1],
		);
	};
	expect(await flags("")).toEqual(["false", "false"]);
	// The foreground service comes with background location, as in Expo.
	expect(await flags(`, location: { isAndroidBackgroundLocationEnabled: true }`)).toEqual([
		"true",
		"true",
	]);
	expect(
		await flags(
			`, location: { isAndroidBackgroundLocationEnabled: true, isAndroidForegroundServiceEnabled: false }`,
		),
	).toEqual(["true", "false"]);
});

test("makes the icon at each density, with a themed shape", async () => {
	const folder = configure(`{ name: "A", id: "a.b", icon: "icon.png", iconBackground: "#123456" }`);
	// A clear square with a white one in the middle.
	const icon = blank(864, 864);
	for (let y = 300; y < 564; y++)
		for (let x = 300; x < 564; x++) icon.data.set([255, 255, 255, 255], (y * 864 + x) * 4);
	fs.writeFileSync(path.join(folder, "icon.png"), writePng(icon));
	syncAndroid(folder, await readConfig(folder));
	const res = (file: string) => readPng(path.join(folder, ".sveltynx/android/res", file));
	expect(read(folder, "res/mipmap-anydpi-v26/ic_launcher.xml")).toContain(
		`<monochrome android:drawable="@mipmap/ic_launcher_monochrome" />`,
	);
	expect(read(folder, "res/values/ic_launcher_background.xml")).toContain("#123456");
	expect(res("mipmap-mdpi/ic_launcher_foreground.png").width).toBe(108);
	expect(res("mipmap-xxxhdpi/ic_launcher_foreground.png").width).toBe(432);
	expect(res("mipmap-xxhdpi/ic_launcher.png").width).toBe(144);
	expect(res("drawable-xxxhdpi/sveltynx_icon.png").width).toBe(864);
	// The older Android's icon is the part a launcher shows: background at the edge, white inside.
	const legacy = res("mipmap-xxxhdpi/ic_launcher.png");
	expect([...legacy.data.subarray((96 * 192 + 20) * 4, (96 * 192 + 20) * 4 + 3)]).toEqual([
		18, 52, 86,
	]);
	expect([...legacy.data.subarray((96 * 192 + 96) * 4, (96 * 192 + 96) * 4 + 3)]).toEqual([
		255, 255, 255,
	]);
	// Without a file, the orange circle, and nothing left of the old icon.
	fs.writeFileSync(path.join(folder, ".sveltynx/android/res/mipmap-hdpi/ic_launcher_old.png"), "");
	syncAndroid(folder, { ...(await readConfig(folder)), icon: undefined });
	expect(res("mipmap-mdpi/ic_launcher_foreground.png").data[(54 * 108 + 54) * 4]).toBe(255);
	const opaque = configure(`{ name: "A", id: "a.b", icon: "icon.png" }`);
	fs.writeFileSync(path.join(opaque, "icon.png"), writePng(blank(432, 432, [9, 9, 9, 255])));
	syncAndroid(opaque, await readConfig(opaque));
	expect(read(opaque, "res/mipmap-anydpi-v26/ic_launcher.xml")).not.toContain("monochrome");
});

test("gives Android the static shortcuts and the alternate icons", async () => {
	const folder = configure(`{
		name: "A",
		id: "com.example.notes",
		quickActions: {
			actions: [
				{ id: "new", title: "New note", icon: "compose", params: { href: "/new" } },
				{ id: "search", title: "@search's", icon: "search" },
			],
			icons: { compose: "compose.png", heart: { foregroundImage: "compose.png", backgroundColor: "#ff0000" } },
		},
		alternateAppIcons: [{ name: "Night", android: { foregroundImage: "compose.png", backgroundColor: "#000000" } }],
	}`);
	fs.writeFileSync(path.join(folder, "compose.png"), writePng(blank(96, 96, [0, 0, 0, 255])));
	const config = await readConfig(folder);
	syncAndroid(folder, config);
	const shortcuts = read(folder, "res/xml/sveltynx_shortcuts.xml");
	expect(shortcuts).toContain(`android:shortcutId="new"`);
	expect(shortcuts).toContain(`android:icon="@mipmap/compose"`);
	expect(shortcuts).toContain(`android:targetPackage="com.example.notes"`);
	expect(shortcuts).toContain(`&#34;href&#34;:&#34;/new&#34;`);
	// The app has no `@sveltynx/quick-actions`, so nothing is in between.
	expect(shortcuts).toContain(`android:targetClass="dev.sveltynx.SveltynxActivity"`);
	expect(shortcutsXml(config)["res/xml/sveltynx_shortcuts.xml"]).toContain(
		`android:targetClass="dev.sveltynx.quickactions.QuickActionActivity"`,
	);
	// "search" is no picture of the config, so Android shows none.
	expect(shortcuts.split("android:icon=")).toHaveLength(2);
	expect(read(folder, "res/values/sveltynx_shortcuts.xml")).toContain(`>\\@search\\'s<`);
	expect(read(folder, "res/raw/sveltynx_keep_icons.xml")).toContain(
		`tools:keep="@mipmap/compose,@mipmap/heart"`,
	);
	expect(read(folder, "res/values/heart_background.xml")).toContain("#ff0000");
	expect(read(folder, "res/mipmap-anydpi-v26/sveltynx_icon_night.xml")).toContain(
		"@mipmap/sveltynx_icon_night_foreground",
	);
	const manifest = read(folder, "AndroidManifest.xml");
	expect(manifest).toContain(`<intent-filter tools:node="remove">`);
	expect(manifest).toContain(`android:name="dev.sveltynx.AppIcon.Default"`);
	expect(manifest).toMatch(
		/AppIcon\.Night"[^>]*android:icon="@mipmap\/sveltynx_icon_night"\s+android:enabled="false"/,
	);
	expect(manifest.split("android.app.shortcuts")).toHaveLength(3);
	// An app made before then has to take the manifest in its build.
	const gradle = path.join(folder, "android/app/build.gradle.kts");
	fs.mkdirSync(path.dirname(gradle), { recursive: true });
	fs.writeFileSync(gradle, "android {}\n");
	expect(() => syncAndroid(folder, config)).toThrow("sourceSets[type].manifest.srcFile");
	fs.writeFileSync(
		gradle,
		fs.readFileSync(new URL("../../create/template/android/app/build.gradle.kts", import.meta.url)),
	);
	syncAndroid(folder, config);
	// Without them, nothing is left.
	syncAndroid(folder, {
		...config,
		quickActions: { actions: [], icons: {} },
		alternateAppIcons: [],
	});
	expect(() => read(folder, "res/xml/sveltynx_shortcuts.xml")).toThrow();
	expect(() => read(folder, "res/mipmap-anydpi-v26/sveltynx_icon_night.xml")).toThrow();
	expect(read(folder, "AndroidManifest.xml")).not.toContain("activity");
});

test("says what is wrong with icons and actions", async () => {
	const fails = (config: string, message: string) =>
		expect(readConfig(configure(`{ name: "A", id: "a.b", ${config} }`))).rejects.toThrow(message);
	await fails(`quickActions: { icons: { "Big-One": "x.png" } }`, '"Big-One"');
	await fails(`quickActions: { icons: { new: "x.png" } }`, "no word of Java");
	await fails(`quickActions: { actions: [{ id: "a" }] }`, "an id and a title");
	await fails(
		`quickActions: { actions: [{ id: "a", title: "A" }, { id: "a", title: "B" }] }`,
		'"a" twice',
	);
	await fails(`alternateAppIcons: [{ name: "dark", ios: "x.png" }]`, "start with a capital");
	await fails(`alternateAppIcons: [{ name: "Dark" }]`, "needs a picture");
	await fails(`alternateAppIcons: [{ name: "Dark", ios: "x.png" }]`, "x.png");
	await fails(`icon: "icon.jpg"`, "has to be a PNG");
	await fails(
		`android: { adaptiveIcon: { backgroundColor: "red" } }`,
		"android.adaptiveIcon.backgroundColor",
	);
});
