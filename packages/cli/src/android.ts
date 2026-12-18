import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { readColors } from "./colors.js";
import type { ResolvedConfig } from "./config.js";
import { nativePackages, packageList } from "./dev-app.js";
import { findModules } from "./modules.js";
import { PHONE_PORTS, type Ports } from "./ports.js";

const ACTIVITY = "dev.sveltynx.SveltynxActivity";

const escapeXml = (text: string) =>
	text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/**
 * Writes what the Gradle project in `android/` takes from `sveltynx.config.js`, next to the project
 * instead of in it, so that the project stays the app's own to change.
 */
export function syncAndroid(root: string, config: ResolvedConfig): void {
	const folder = path.join(root, ".sveltynx", "android");
	const write = (name: string, content: string) => {
		const file = path.join(folder, name);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		// Gradle does its work again for a file with a new date.
		if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== content) {
			fs.writeFileSync(file, content);
		}
	};
	const library = createRequire(import.meta.url).resolve("@sveltynx/android/package.json");
	const properties = {
		name: config.name,
		id: config.id,
		version: config.version,
		build: config.build,
		scheme: config.scheme,
		server: config.server,
		host: config.server ? new URL(config.server).hostname : "app.invalid",
		devBundle: `http://localhost:${PHONE_PORTS.native}`,
		devServer: `http://localhost:${PHONE_PORTS.web}`,
		library: path.dirname(library),
		firebase: Boolean(config.android.googleServicesFile),
		// Lynx DevTool in the debug build.
		inspector: config.android.inspector,
		// What `@sveltynx/camera` reads codes with.
		scanner: config.media.scanner.android || "none",
		backgroundPlayback: config.media.backgroundPlayback,
		recording: Boolean(config.media.recording),
		// Whether `@sveltynx/sensors` gets Google Play services, for the past steps.
		pedometerPlayServices: config.sensors.pedometerPlayServicesEnabled,
		// Whether `@sveltynx/location` gets Google Play services, for what the user is doing.
		motionActivityPlayServices: config.location.motionActivityPlayServicesEnabled,
		// What `@sveltynx/sharing` lets other apps share with this one.
		shareSingle: config.sharing.android.singleShareMimeTypes.join(","),
		shareMultiple: config.sharing.android.multipleShareMimeTypes.join(","),
		// Packages with native code, as `name=folder`. `settings.gradle.kts` adds them to the app.
		modules: findModules(root)
			.filter(({ manifest }) => manifest.android)
			.map(({ id, folder, manifest }) => `${id}=${path.join(folder, String(manifest.android))}`)
			.join(";"),
	};
	write(
		"app.properties",
		Object.entries(properties)
			.map(([key, value]) => `${key}=${escapeProperty(String(value))}\n`)
			.join(""),
	);

	const colors = (background: string) => `<resources>
	<color name="sveltynx_splash">${background}</color>
	<color name="sveltynx_icon">${config.iconBackground}</color>
</resources>
`;
	write("res/values/sveltynx.xml", colors(config.splash.background));
	write("res/values-night/sveltynx.xml", colors(config.splash.darkBackground));
	write(
		"res/values/sveltynx_name.xml",
		`<resources>\n\t<string name="app_name">${escapeXml(config.name)}</string>\n</resources>\n`,
	);
	const own = Object.entries(readColors(root)).flatMap(([scheme, colors]) =>
		Object.entries(colors).map(
			([name, color]) =>
				`\t<color name="sveltynx_${scheme}_${name.replaceAll("-", "_")}">${color}</color>\n`,
		),
	);
	// They go over those of `@sveltynx/dialogs`.
	write("res/values/sveltynx_colors.xml", `<resources>\n${own.join("")}</resources>\n`);
	// The library's own one, which is empty, stands in for it.
	const languages = path.join(folder, "res/xml/sveltynx_languages.xml");
	if (config.languages.length) {
		write(
			"res/xml/sveltynx_languages.xml",
			`<locale-config xmlns:android="http://schemas.android.com/apk/res/android">\n${config.languages
				.map((tag) => `\t<locale android:name="${tag}" />\n`)
				.join("")}</locale-config>\n`,
		);
	} else {
		fs.rmSync(languages, { force: true });
	}
	updateManifest(path.join(root, "android/app/src/main/AndroidManifest.xml"));
	const firebase = firebaseValues(config);
	write(
		"res/values/sveltynx_firebase.xml",
		`<resources>\n${Object.entries(firebase)
			.map(
				([name, value]) =>
					`\t<string name="${name}" translatable="false">${escapeXml(value)}</string>\n`,
			)
			.join("")}</resources>\n`,
	);
	// What `@sveltynx/store-review` opens. Empty when the config has none.
	write(
		"res/values/sveltynx_store.xml",
		`<resources>\n\t<string name="sveltynx_play_store_url" translatable="false">${escapeXml(config.android.playStoreUrl ?? "")}</string>\n</resources>\n`,
	);
	// What the development app compares with the project's packages. A release build drops it.
	write(
		"res/values/sveltynx_dev.xml",
		`<resources>\n\t<string name="sveltynx_native_packages" translatable="false">${escapeXml(packageList(nativePackages(root).android))}</string>\n</resources>\n`,
	);
	// The module finds it by its name, which the shrinking of a release build does not see.
	write(
		"res/raw/sveltynx_keep.xml",
		`<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@string/sveltynx_play_store_url" />\n`,
	);
	const icon = `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
	<background android:drawable="@color/sveltynx_icon" />
	<foreground android:drawable="@drawable/sveltynx_icon" />
</adaptive-icon>
`;
	write("res/mipmap-anydpi-v26/ic_launcher.xml", icon);
	const image = path.join(folder, "res/drawable-nodpi/sveltynx_icon.png");
	const letter = path.join(folder, "res/drawable/sveltynx_icon.xml");
	fs.rmSync(config.icon ? letter : image, { force: true });
	if (config.icon) {
		fs.mkdirSync(path.dirname(image), { recursive: true });
		const bytes = fs.readFileSync(config.icon);
		if (!fs.existsSync(image) || !fs.readFileSync(image).equals(bytes))
			fs.writeFileSync(image, bytes);
	} else {
		write(
			"res/drawable/sveltynx_icon.xml",
			`<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
	<path android:fillColor="#ff3e00" android:pathData="M54,34a20,20 0,1 0,0 40a20,20 0,1 0,0 -40z" />
</vector>
`,
		);
	}
}

/** What Firebase looks for in the app's texts when it starts. Google's Gradle plugin makes the same. */
function firebaseValues({ id, android }: ResolvedConfig): Record<string, string> {
	const file = android.googleServicesFile;
	if (!file) return {};
	const { project_info: project, client: apps } = JSON.parse(fs.readFileSync(file, "utf8"));
	const ids: string[] = (apps ?? []).map(
		(app: GoogleApp) => app.client_info.android_client_info?.package_name,
	);
	const app: GoogleApp | undefined = apps?.[ids.indexOf(id)];
	if (!project || !app) {
		throw new Error(
			`${file} is for ${ids.join(" and ") || "no Android app"}, not for "${id}". Add the app to the Firebase project, and download the file again`,
		);
	}
	const values = {
		google_app_id: app.client_info.mobilesdk_app_id,
		gcm_defaultSenderId: project.project_number,
		google_api_key: app.api_key[0]?.current_key,
		project_id: project.project_id,
		google_storage_bucket: project.storage_bucket,
	};
	return Object.fromEntries(Object.entries(values).filter(([, value]) => value));
}

interface GoogleApp {
	client_info: { mobilesdk_app_id: string; android_client_info?: { package_name: string } };
	api_key: { current_key: string }[];
}

/** In a .properties file `\`, `:` and letters outside Latin 1 need a backslash. */
const escapeProperty = (text: string) =>
	text
		.replace(/\\/g, "\\\\")
		.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** The tools' usual places, for a terminal that was not set up for Android. */
export function environment(): NodeJS.ProcessEnv {
	const exists = (candidates: (string | undefined)[]) =>
		candidates.find((candidate) => candidate && fs.existsSync(candidate));
	const home = os.homedir();
	const sdk = exists([
		process.env.ANDROID_HOME,
		process.env.ANDROID_SDK_ROOT,
		path.join(home, "Android/Sdk"),
		path.join(home, "Library/Android/sdk"),
		process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android/Sdk"),
	]);
	if (!sdk) {
		throw new Error("The Android SDK was not found. Install Android Studio, or set ANDROID_HOME");
	}
	const hasJava = process.env.JAVA_HOME || spawnSync("java", ["-version"]).status === 0;
	const java = hasJava
		? process.env.JAVA_HOME
		: exists([
				path.join(home, "android-studio/jbr"),
				"/opt/android-studio/jbr",
				"/Applications/Android Studio.app/Contents/jbr/Contents/Home",
				"C:/Program Files/Android/Android Studio/jbr",
			]);
	if (!hasJava && !java)
		throw new Error("Java was not found. Install Android Studio, or set JAVA_HOME");
	return { ...process.env, ANDROID_HOME: sdk, ...(java && { JAVA_HOME: java }) };
}

function run(command: string, args: string[], options: { cwd?: string; env: NodeJS.ProcessEnv }) {
	const { status, error } = spawnSync(command, args, {
		...options,
		stdio: "inherit",
		shell: process.platform === "win32",
	});
	if (error) throw error;
	if (status !== 0) throw new Error(`${path.basename(command)} ${args.join(" ")} failed`);
}

const adbOf = (env: NodeJS.ProcessEnv) =>
	path.join(String(env.ANDROID_HOME), "platform-tools", "adb");

function devices(env: NodeJS.ProcessEnv): string[] {
	const { stdout } = spawnSync(adbOf(env), ["devices"], { encoding: "utf8" });
	return [...(stdout ?? "").matchAll(/^(\S+)\tdevice$/gm)].map(([, serial]) => serial as string);
}

/** Lets phones on a cable and emulators reach this computer's servers as their own localhost. */
export function connectPhones(ports: Ports): void {
	let env: NodeJS.ProcessEnv;
	try {
		env = environment();
	} catch {
		// Only the website is being worked on.
		return;
	}
	// With ANDROID_SERIAL set, only that device: dev servers of other projects may own the rest.
	const only = env.ANDROID_SERIAL;
	for (const serial of devices(env).filter((serial) => !only || serial === only)) {
		for (const name of ["web", "native"] as const) {
			const reverse = (phone: number) =>
				spawnSync(adbOf(env), ["-s", serial, "reverse", `tcp:${phone}`, `tcp:${ports[name]}`]);
			reverse(PHONE_PORTS[name]);
			// The development app's manifest names the real ports.
			if (ports[name] !== PHONE_PORTS[name]) reverse(ports[name]);
		}
	}
}

/** Runs tasks of the app's own Gradle project. */
export function gradle(root: string, tasks: string[], env: NodeJS.ProcessEnv): void {
	const project = path.join(root, "android");
	if (!fs.existsSync(project)) throw new Error(`There is no Android project in ${project}`);
	const file = path.join(project, process.platform === "win32" ? "gradlew.bat" : "gradlew");
	// Some package managers lose the mark that it can run.
	if (process.platform !== "win32") fs.chmodSync(file, 0o755);
	run(file, ["-q", ...tasks], { cwd: project, env });
}

/** Builds the app, and installs and opens it on the connected phone or emulator. */
export function runAndroid(
	root: string,
	{ id }: ResolvedConfig,
	{
		release,
		device,
		ports,
	}: { release: boolean; device?: string | undefined; ports?: Ports | undefined },
): void {
	const env = environment();
	const found = devices(env);
	const serial = device ?? env.ANDROID_SERIAL ?? found[0];
	if (!serial || !found.includes(serial)) {
		throw new Error(
			`${device ? `The device ${device} is not connected` : "No phone or emulator is connected"}. Start an emulator in Android Studio, or connect a phone with USB debugging on`,
		);
	}
	const type = release ? "release" : "debug";
	gradle(root, [release ? "assembleRelease" : "assembleDebug"], env);
	const adb = adbOf(env);
	run(
		adb,
		[
			"-s",
			serial,
			"install",
			"-r",
			path.join(root, `android/app/build/outputs/apk/${type}/app-${type}.apk`),
		],
		{ env },
	);
	if (ports) connectPhones(ports);
	run(adb, ["-s", serial, "shell", "am", "start", "-n", `${id}/${ACTIVITY}`], { env });
}

/**
 * Adds to the app's manifest what Android takes only from there, for apps made before Sveltynx
 * needed it: the app's languages, and an activity that stays when the language changes. It changes
 * nothing that is there already.
 */
export function updateManifest(file: string): void {
	if (!fs.existsSync(file)) return;
	const before = fs.readFileSync(file, "utf8");
	let text = before.replace(/<application\b(?![^>]*android:localeConfig=)/, (tag) => {
		const indent = before.match(/<application\b[^>]*?\n(\s+)android:/)?.[1];
		return indent
			? `${tag}\n${indent}android:localeConfig="@xml/sveltynx_languages"`
			: `${tag} android:localeConfig="@xml/sveltynx_languages"`;
	});
	text = text.replace(
		/(<activity\b[^>]*android:name="dev\.sveltynx\.SveltynxActivity"[^>]*android:configChanges=")([^"]*)"/,
		(_, start: string, changes: string) => {
			const list = changes.split("|").filter(Boolean);
			for (const change of ["locale", "layoutDirection"])
				if (!list.includes(change)) list.push(change);
			return `${start}${list.join("|")}"`;
		},
	);
	if (text !== before) fs.writeFileSync(file, text);
}
