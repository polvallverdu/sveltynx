import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { javaOf } from "./banner.js";
import { readColors } from "./colors.js";
import { HEADSET_WINDOW, MISSING_GOOGLE_MAPS_KEY, type ResolvedConfig } from "./config.js";
import { nativePackages, packageList } from "./dev-app.js";
import {
	alternateIconName,
	androidIcons,
	iconKey,
	shortcutIconNames,
	writeIcons,
} from "./icons.js";
import { findModules } from "./modules.js";
import { PHONE_PORTS, type Ports } from "./ports.js";

const ACTIVITY = "dev.sveltynx.SveltynxActivity";

const escapeXml = (text: string) =>
	text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/**
 * Writes what the Gradle project in `android/` takes from `sveltynx.config.js`, next to the project
 * instead of in it, so that the project stays the app's own to change.
 */
export function syncAndroid(root: string, config: ResolvedConfig, quest = false): void {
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
	const modules = findModules(root);
	const hasMaps = modules.some(({ name }) => name === "@sveltynx/maps");
	// Meta Quest gets MapLibre, which needs no key.
	const isGoogleMap = config.maps.android === "google" && !quest;
	if (hasMaps && isGoogleMap && !config.maps.googleMapsApiKey.android) {
		throw new Error(MISSING_GOOGLE_MAPS_KEY);
	}
	const headset = config.android.headset ?? (quest ? HEADSET_WINDOW : undefined);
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
		// Meta Quest has no Firebase Cloud Messaging.
		firebase: Boolean(config.android.googleServicesFile) && !quest,
		// The launcher of Android TV, with the banner in the resources.
		tv: Boolean(config.android.tv),
		// The window's first size on a headset. Meta Quest opens a narrow one without it.
		headsetWidth: headset?.width ?? "",
		headsetHeight: headset?.height ?? "",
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
		// What `startLocationUpdatesAsync` and `startGeofencingAsync` may do while the app is closed.
		backgroundLocation: config.location.isAndroidBackgroundLocationEnabled,
		locationService: config.location.isAndroidForegroundServiceEnabled,
		// What `@sveltynx/sharing` lets other apps share with this one.
		shareSingle: config.sharing.android.singleShareMimeTypes.join(","),
		shareMultiple: config.sharing.android.multipleShareMimeTypes.join(","),
		// Whether `@sveltynx/sqlite` can encrypt.
		useSQLCipher: config.sqlite.useSQLCipher,
		// What `@sveltynx/maps` draws with, its key, and whether it may show where the user is.
		maps: config.maps.android,
		googleMapsApiKey: hasMaps && isGoogleMap ? (config.maps.googleMapsApiKey.android ?? "") : "",
		mapsUserLocation: Boolean(config.maps.userLocation),
		// What `@sveltynx/widgets` writes a receiver for, each.
		widgets: JSON.stringify(
			config.widgets.widgets.flatMap(({ android, ...widget }) =>
				android ? [{ ...widget, android }] : [],
			),
		),
		// Packages with native code, as `name=folder`. `settings.gradle.kts` adds them to the app.
		modules: modules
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
	const firebase = quest ? {} : firebaseValues(config);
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
	// The old places of the icon, before each density had its own.
	fs.rmSync(path.join(folder, "res/drawable-nodpi/sveltynx_icon.png"), { force: true });
	fs.rmSync(path.join(folder, "res/drawable/sveltynx_icon.xml"), { force: true });
	writeIcons(folder, iconKey(config), () => androidIcons(config, javaOf(javaEnvironment())));
	// Without `@sveltynx/quick-actions`, nothing in the app is the trampoline the shortcuts go through.
	const trampoline = modules.some(({ name }) => name === "@sveltynx/quick-actions");
	const shortcuts = shortcutsXml(config, trampoline);
	for (const [name, content] of Object.entries(shortcuts)) {
		if (content) write(name, content);
		else fs.rmSync(path.join(folder, name), { force: true });
	}
	write("AndroidManifest.xml", launcherManifest(config, quest));
	checkLauncherManifest(root, config, quest);
}

/** Text for Android's resources, where quotes, `@` and `?` at the start mean something. */
const androidString = (text: string) =>
	escapeXml(text)
		.replace(/^([@?])/, "\\$1")
		.replace(/&#39;/g, "\\'")
		.replace(/&#34;/g, '\\"');

/** What a launcher's shortcut opens, which `@sveltynx/quick-actions` reads. */
export const QUICK_ACTION = "dev.sveltynx.QUICK_ACTION";

/**
 * What a shortcut starts. A launcher starts it in a task of its own and clears that, so the shortcut
 * of an app that runs does not make the app's activity anew: this one hands the intent on.
 */
export const QUICK_ACTION_ACTIVITY = "dev.sveltynx.quickactions.QuickActionActivity";

/** The component that shows the icon in the launcher, when the user can choose the icon. */
export const iconAlias = (name: string) => `dev.sveltynx.AppIcon.${name}`;

/**
 * The quick actions of `sveltynx.config.js`, as Android's static shortcuts, with their texts, and the
 * pictures that only JavaScript names, which shrinking would remove. Null removes a file.
 */
export function shortcutsXml(
	config: ResolvedConfig,
	trampoline = true,
): Record<string, string | null> {
	const { actions, icons } = config.quickActions;
	const names = shortcutIconNames(config);
	const keep = names.length
		? `<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="${names.map((name) => `@mipmap/${name}`).join(",")}" />\n`
		: null;
	if (!actions.length)
		return {
			"res/xml/sveltynx_shortcuts.xml": null,
			"res/values/sveltynx_shortcuts.xml": null,
			"res/raw/sveltynx_keep_icons.xml": keep,
		};
	const label = (i: number) => `sveltynx_shortcut_${i}`;
	const shortcuts = actions.map((action, i) => {
		const data = JSON.stringify({
			id: action.id,
			title: action.title,
			subtitle: action.subtitle ?? null,
			icon: action.icon ?? null,
			params: action.params ?? null,
		});
		const icon =
			action.icon && icons[action.icon] ? `\n\t\tandroid:icon="@mipmap/${action.icon}"` : "";
		return `\t<shortcut
		android:shortcutId="${escapeXml(action.id)}"
		android:enabled="true"${icon}
		android:shortcutShortLabel="@string/${label(i)}"
		android:shortcutLongLabel="@string/${label(i)}">
		<intent
			android:action="${QUICK_ACTION}"
			android:targetPackage="${config.id}"
			android:targetClass="${trampoline ? QUICK_ACTION_ACTIVITY : ACTIVITY}">
			<extra android:name="${QUICK_ACTION}" android:value="${escapeXml(data)}" />
		</intent>
	</shortcut>
`;
	});
	return {
		"res/xml/sveltynx_shortcuts.xml": `<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">\n${shortcuts.join("")}</shortcuts>\n`,
		"res/values/sveltynx_shortcuts.xml": `<resources>\n${actions
			.map((action, i) => `\t<string name="${label(i)}">${androidString(action.title)}</string>\n`)
			.join("")}</resources>\n`,
		"res/raw/sveltynx_keep_icons.xml": keep,
	};
}

/**
 * What the app's build adds to its manifest: the static shortcuts on the launcher's activity and,
 * when the user can choose the icon, one alias of the activity for each icon. Only the one that is
 * on shows in the launcher, so the activity's own entry there goes.
 */
export function launcherManifest(config: ResolvedConfig, quest = false): string {
	const shortcuts = config.quickActions.actions.length
		? `\n\t\t\t<meta-data android:name="android.app.shortcuts" android:resource="@xml/sveltynx_shortcuts" />`
		: "";
	const launcher = `
			<intent-filter>
				<action android:name="android.intent.action.MAIN" />
				<category android:name="android.intent.category.LAUNCHER" />
			</intent-filter>`;
	const icons = config.alternateAppIcons.filter((icon) => icon.android);
	const meta = quest ? questManifest() : { root: "", manifest: "", application: "" };
	const open = `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools"${meta.root}>\n${meta.manifest}\t<application>\n${meta.application}`;
	const close = "\t</application>\n</manifest>\n";
	// Meta's store asks that the activity that starts the app is not in the recent apps.
	const recents = quest ? ` android:excludeFromRecents="true"` : "";
	if (!icons.length) {
		if (!shortcuts && !quest) return `${open}${close}`;
		return `${open}\t\t<activity android:name="dev.sveltynx.SveltynxActivity"${recents}>${shortcuts}\n\t\t</activity>\n${close}`;
	}
	const alias = (name: string, icon: string, enabled: boolean) => `\t\t<activity-alias
			android:name="${iconAlias(name)}"
			android:targetActivity="dev.sveltynx.SveltynxActivity"
			android:icon="@mipmap/${icon}"
			android:enabled="${enabled}"
			android:exported="true">${launcher}${shortcuts}
		</activity-alias>
`;
	return `${open}\t\t<activity android:name="dev.sveltynx.SveltynxActivity"${recents}>
			<intent-filter tools:node="remove">
				<action android:name="android.intent.action.MAIN" />
				<category android:name="android.intent.category.LAUNCHER" />
			</intent-filter>
		</activity>
${alias("Default", "ic_launcher", true)}${icons.map((icon) => alias(icon.name, alternateIconName(icon.name), false)).join("")}${close}`;
}

/** Apps made before Sveltynx wrote a manifest of its own do not take it. */
function checkLauncherManifest(root: string, config: ResolvedConfig, quest: boolean) {
	const needed =
		config.quickActions.actions.length || config.alternateAppIcons.some((icon) => icon.android);
	const file = path.join(root, "android/app/build.gradle.kts");
	if ((!needed && !quest) || !fs.existsSync(file)) return;
	const text = fs.readFileSync(file, "utf8");
	const missing = [
		!text.includes(".sveltynx/android/AndroidManifest.xml") &&
			`	for (type in listOf("debug", "release")) sourceSets[type].manifest.srcFile("../../.sveltynx/android/AndroidManifest.xml")`,
		quest &&
			!text.includes("sveltynx.quest") &&
			`	// In "defaultConfig { }", in place of "minSdk = 24": Meta's store takes 29 and newer.
		minSdk = if (providers.gradleProperty("sveltynx.quest").orNull == "true") 32 else 24`,
	].filter(Boolean);
	if (!missing.length) return;
	throw new Error(
		`${quest ? "The build for Meta Quest" : "Quick actions and alternate icons"} need${missing.length > 1 || !quest ? "" : "s"} ${missing.length > 1 ? "these lines" : "a line"} in ${file}, in "android { }":\n\n${missing.join("\n\n")}`,
	);
}

/**
 * What Meta's store asks of an app's manifest, over what the app has. Meta's page:
 * https://developers.meta.com/horizon/resources/publish-mobile-manifest/
 */
const questManifest = () => ({
	root: ` android:installLocation="auto"`,
	manifest: `\t<!-- A window in the room: it needs no tracking of the head in six directions. -->
	<uses-feature android:name="android.hardware.vr.headtracking" android:required="false" android:version="1" />
${questPermissions().join("")}`,
	application: `\t\t<meta-data android:name="com.oculus.supportedDevices" android:value="quest2|questpro|quest3|quest3s|vrglasses" />
		<!-- Google Play's photo picker for older phones. -->
		<service android:name="com.google.android.gms.metadata.ModuleDependencies" tools:node="remove" />
`,
});

/**
 * The permissions that Meta's store refuses, taken out of the Quest build, as of April 2025. A module
 * that needs one, such as the calendar's, then finds that the user did not give it.
 * https://developers.meta.com/horizon/resources/permissions-prohibited/
 */
export const QUEST_PROHIBITED_PERMISSIONS = `
	ACCEPT_HANDOVER ACCESS_BACKGROUND_LOCATION ACCESS_CHECKIN_PROPERTIES ACCESS_LOCATION_EXTRA_COMMANDS ACCESS_NOTIFICATION_POLICY ACCOUNT_MANAGER
	ACTIVITY_RECOGNITION ADD_VOICEMAIL ANSWER_PHONE_CALLS BIND_ACCESSIBILITY_SERVICE BIND_APPWIDGET BIND_AUTOFILL_SERVICE
	BIND_CALL_REDIRECTION_SERVICE BIND_CARRIER_MESSAGING_CLIENT_SERVICE BIND_CARRIER_MESSAGING_SERVICE BIND_CARRIER_SERVICES BIND_CHOOSER_TARGET_SERVICE BIND_CONDITION_PROVIDER_SERVICE
	BIND_CONTROLS BIND_DEVICE_ADMIN BIND_DREAM_SERVICE BIND_INCALL_SERVICE BIND_INPUT_METHOD BIND_MIDI_DEVICE_SERVICE
	BIND_NFC_SERVICE BIND_NOTIFICATION_LISTENER_SERVICE BIND_PRINT_SERVICE BIND_QUICK_ACCESS_WALLET_SERVICE BIND_QUICK_SETTINGS_TILE BIND_REMOTEVIEWS
	BIND_SCREENING_SERVICE BIND_TELECOM_CONNECTION_SERVICE BIND_TEXT_SERVICE BIND_TV_INPUT BIND_VISUAL_VOICEMAIL_SERVICE BIND_VOICE_INTERACTION
	BIND_VR_LISTENER_SERVICE BIND_WALLPAPER BLUETOOTH_PRIVILEGED BODY_SENSORS BROADCAST_PACKAGE_REMOVED BROADCAST_SMS
	BROADCAST_WAP_PUSH CALL_PHONE CALL_PRIVILEGED CAPTURE_AUDIO_OUTPUT CHANGE_COMPONENT_ENABLED_STATE CHANGE_CONFIGURATION
	CLEAR_APP_CACHE CONTROL_LOCATION_UPDATES DELETE_CACHE_FILES DELETE_PACKAGES DIAGNOSTIC DUMP
	FACTORY_TEST GET_ACCOUNTS GET_ACCOUNTS_PRIVILEGED INSTALL_LOCATION_PROVIDER INSTALL_PACKAGES INSTANT_APP_FOREGROUND_SERVICE
	LOADER_USAGE_STATS LOCATION_HARDWARE MANAGE_DOCUMENTS MANAGE_MEDIA MANAGE_ONGOING_CALLS MASTER_CLEAR
	MEDIA_CONTENT_CONTROL MODIFY_PHONE_STATE MOUNT_FORMAT_FILESYSTEMS MOUNT_UNMOUNT_FILESYSTEMS PACKAGE_USAGE_STATS PROCESS_OUTGOING_CALLS
	QUERY_ALL_PACKAGES READ_CALENDAR READ_CALL_LOG READ_CONTACTS READ_INPUT_STATE READ_LOGS
	READ_PHONE_NUMBERS READ_PHONE_STATE READ_PRECISE_PHONE_STATE READ_SMS READ_VOICEMAIL REBOOT
	RECEIVE_MMS RECEIVE_SMS RECEIVE_WAP_PUSH REQUEST_DELETE_PACKAGES REQUEST_INSTALL_PACKAGES SEND_RESPOND_VIA_MESSAGE
	SEND_SMS SET_ALWAYS_FINISH SET_ANIMATION_SCALE SET_DEBUG_APP SET_PROCESS_LIMIT SET_TIME
	SET_TIME_ZONE SIGNAL_PERSISTENT_PROCESSES SMS_FINANCIAL_TRANSACTIONS START_FOREGROUND_SERVICES_FROM_BACKGROUND START_VIEW_PERMISSION_USAGE STATUS_BAR
	SYSTEM_ALERT_WINDOW UNINSTALL_SHORTCUT UPDATE_DEVICE_STATS USB_CAMERA USE_ICC_AUTH_WITH_DEVICE_IDENTIFIER USE_SIP
	UWB_RANGING WRITE_APN_SETTINGS WRITE_CALENDAR WRITE_CALL_LOG WRITE_CONTACTS WRITE_GSERVICES
	WRITE_SECURE_SETTINGS WRITE_SETTINGS WRITE_VOICEMAIL
`
	.trim()
	.split(/\s+/);

function questPermissions(): string[] {
	return [
		...QUEST_PROHIBITED_PERMISSIONS.map((name) => `android.permission.${name}`),
		// What location asked for in place of ACTIVITY_RECOGNITION before Android 10.
		"com.google.android.gms.permission.ACTIVITY_RECOGNITION",
	].map((name) => `\t<uses-permission android:name="${name}" tools:node="remove" />\n`);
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

/** The environment for Android's tools, or the process's own where they are not found. */
function javaEnvironment(): NodeJS.ProcessEnv {
	try {
		return environment();
	} catch {
		return process.env;
	}
}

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

/** The Gradle property that makes the build for Meta Quest. Modules read it to leave Google out. */
export const QUEST_PROPERTY = "sveltynx.quest";

/** Runs tasks of the app's own Gradle project. `quest` makes the build for Meta Quest. */
export function gradle(root: string, tasks: string[], env: NodeJS.ProcessEnv, quest = false): void {
	const project = path.join(root, "android");
	if (!fs.existsSync(project)) throw new Error(`There is no Android project in ${project}`);
	const file = path.join(project, process.platform === "win32" ? "gradlew.bat" : "gradlew");
	// Some package managers lose the mark that it can run.
	if (process.platform !== "win32") fs.chmodSync(file, 0o755);
	// Gradle's cache keeps the other kind of build apart, as the property is one of its inputs.
	run(file, ["-q", ...(quest ? [`-P${QUEST_PROPERTY}=true`] : []), ...tasks], {
		cwd: project,
		env,
	});
}

/** Builds the app, and installs and opens it on the connected phone or emulator. */
/** Where Gradle puts the app. */
const apkOf = (type: string) => `android/app/build/outputs/apk/${type}/app-${type}.apk`;

/** Builds the app without a phone, such as on a build server. */
export function buildAndroid(root: string, release: boolean, quest = false): void {
	const type = release ? "release" : "debug";
	gradle(root, [release ? "assembleRelease" : "assembleDebug"], environment(), quest);
	const file = apkOf(type);
	const size = (fs.statSync(path.join(root, file)).size / 1e6).toFixed(1);
	console.log(`\nBuilt ${file}, ${size} MB\n`);
}

export function runAndroid(
	root: string,
	{ id }: ResolvedConfig,
	{
		release,
		device,
		ports,
		quest = false,
	}: {
		release: boolean;
		device?: string | undefined;
		ports?: Ports | undefined;
		quest?: boolean;
	},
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
	gradle(root, [release ? "assembleRelease" : "assembleDebug"], env, quest);
	const adb = adbOf(env);
	run(adb, ["-s", serial, "install", "-r", path.join(root, apkOf(type))], { env });
	if (ports) connectPhones(ports);
	run(adb, ["-s", serial, "shell", "am", "start", "-n", `${id}/${ACTIVITY}`], { env });
}

/**
 * Adds to the app's manifest what Android takes only from there, for apps made before Sveltynx
 * needed it: the app's languages, and an activity that stays when the language changes, or when the
 * phone goes into a dock. It changes nothing that is there already.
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
			for (const change of [
				"locale",
				"layoutDirection",
				// A dock, or another display, with a mouse and a keyboard.
				"navigation",
				"touchscreen",
				"colorMode",
			])
				if (!list.includes(change)) list.push(change);
			return `${start}${list.join("|")}"`;
		},
	);
	if (text !== before) fs.writeFileSync(file, text);
}
