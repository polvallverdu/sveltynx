import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncAndroid } from "../src/android.js";
import { readConfig } from "../src/config.js";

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
		.replace("|locale|layoutDirection", "");
	expect(old).not.toContain("localeConfig");
	fs.mkdirSync(path.dirname(file), { recursive: true });
	fs.writeFileSync(file, old);
	syncAndroid(folder, await readConfig(folder));
	const now = fs.readFileSync(file, "utf8");
	expect(now).toContain(`<application\n\t\tandroid:localeConfig="@xml/sveltynx_languages"\n`);
	expect(now).toContain('|density|locale|layoutDirection"');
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
