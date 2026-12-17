import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * `zxing` is open source and sends nothing. `google` is ML Kit, which Google Play services fetches
 * for the app, and `google-bundled` is ML Kit inside the app. ML Kit tells Google how it is used.
 */
export type AndroidScanner = "zxing" | "google" | "google-bundled";
const SCANNERS = {
	android: ["zxing", "google", "google-bundled", false],
	ios: ["apple", false],
} as const;

/** What `sveltynx.config.js` exports. */
export interface Config {
	/** The name under the icon. */
	name: string;
	/** The app's id in the stores, such as `com.example.app`. It cannot change after a release. */
	id: string;
	/** What users see, such as `1.2.0`. */
	version?: string;
	/** Goes up by one with each upload to a store. */
	build?: number;
	/** Links that start with `scheme://` open the app. */
	scheme?: string;
	/** The website's address. The released app sends `load`, `fetch` and form actions there. */
	server?: string;
	/**
	 * The languages the app has texts in, such as `["en", "es"]`, the main one first. The phone's
	 * settings then let the user choose one for this app.
	 */
	languages?: string[];
	/** A square PNG of at least 432 pixels. Android cuts off its outer third. */
	icon?: string;
	/** The color behind the icon. */
	iconBackground?: string;
	/** The screen while the app starts. It shows the icon on these colors. */
	splash?: { background?: string; darkBackground?: string };
	/**
	 * Installed apps take new versions of the pages from the website, without the store. An app takes
	 * only those made for its native code, which `runtimeVersion` names. Without one it comes from the
	 * native code itself.
	 */
	updates?: boolean | { runtimeVersion?: string };
	/** What sound, video and the camera may do. */
	media?: {
		/**
		 * What reads the codes for `@sveltynx/camera`, on each phone. The app gets only the code of that
		 * one. `false` leaves it out.
		 */
		scanner?: false | { android?: AndroidScanner | false; ios?: "apple" | false };
		/**
		 * Sound plays on with the screen locked or in another app, with its controls on the lock screen.
		 * Google Play and the App Store ask why an app does it.
		 */
		backgroundPlayback?: boolean;
		/**
		 * The app records the microphone, so it asks for the permission. iOS shows `true` as a plain
		 * reason, or the text given here.
		 */
		recording?: boolean | string;
	};
	android?: {
		/** The `google-services.json` of the app's Firebase project, for notifications from a server. */
		googleServicesFile?: string;
	};
	ios?: {
		/** Goes into Info.plist, over what the modules put there, such as `NSCameraUsageDescription`. */
		infoPlist?: Record<string, unknown>;
		entitlements?: Record<string, unknown>;
		/** Goes into Apple's privacy manifest, such as `NSPrivacyCollectedDataTypes`. */
		privacyInfo?: Record<string, unknown>;
	};
}

export interface ResolvedConfig
	extends Required<Omit<Config, "icon" | "splash" | "updates" | "media" | "android" | "ios">> {
	updates: { runtimeVersion?: string } | undefined;
	media: {
		scanner: { android: AndroidScanner | false; ios: "apple" | false };
		backgroundPlayback: boolean;
		recording: string | false;
	};
	android: { googleServicesFile: string | undefined };
	ios: Required<NonNullable<Config["ios"]>>;
	icon: string | undefined;
	splash: { background: string; darkBackground: string };
}

/** Gives the editor the types of `sveltynx.config.js`. */
export const defineConfig = (config: Config): Config => config;

export async function readConfig(root: string): Promise<ResolvedConfig> {
	const file = ["sveltynx.config.js", "sveltynx.config.ts"]
		.map((name) => path.join(root, name))
		.find((file) => fs.existsSync(file));
	if (!file) throw new Error(`There is no sveltynx.config.js in ${root}`);
	const { default: config } = (await import(pathToFileURL(file).href)) as { default?: Config };
	if (!config?.name || !config.id) throw new Error(`${file} needs a name and an id`);
	if (!/^[a-z]\w*(\.[a-z]\w*)+$/i.test(config.id)) {
		throw new Error(`"${config.id}" in ${file} is not an app id. Use one like com.example.app`);
	}
	const icon = config.icon && path.resolve(root, config.icon);
	if (icon && !fs.existsSync(icon))
		throw new Error(`${file} names the icon ${icon}, which is not there`);
	const google = config.android?.googleServicesFile;
	const googleServicesFile = google && path.resolve(root, google);
	if (googleServicesFile && !fs.existsSync(googleServicesFile))
		throw new Error(`${file} names ${googleServicesFile}, which is not there`);
	const languages = (config.languages ?? []).map((tag) => {
		try {
			return Intl.getCanonicalLocales(tag)[0] as string;
		} catch {
			throw new Error(`"${tag}" in ${file} is not a language tag. Use one like "en" or "pt-BR"`);
		}
	});
	const updates = config.updates === true ? {} : config.updates || undefined;
	if (updates?.runtimeVersion !== undefined && !/^[\w.-]+$/.test(updates.runtimeVersion)) {
		throw new Error(`runtimeVersion in ${file} can only have letters, digits, ".", "_" and "-"`);
	}
	const chosen = config.media?.scanner;
	const scanner: ResolvedConfig["media"]["scanner"] =
		chosen === false
			? { android: false, ios: false }
			: { android: chosen?.android ?? "zxing", ios: chosen?.ios ?? "apple" };
	for (const platform of ["android", "ios"] as const) {
		const known: readonly unknown[] = SCANNERS[platform];
		if (known.includes(scanner[platform])) continue;
		const names = known.map((one) => JSON.stringify(one)).join(", ");
		throw new Error(`media.scanner.${platform} in ${file} has to be one of ${names}`);
	}
	const colors = {
		iconBackground: config.iconBackground ?? "#ffffff",
		background: config.splash?.background ?? "#ffffff",
		darkBackground: config.splash?.darkBackground ?? "#000000",
	};
	for (const [name, color] of Object.entries(colors)) {
		if (!/^#[\da-f]{6}$/i.test(color)) throw new Error(`${name} in ${file} must look like #ff3e00`);
	}
	return {
		name: config.name,
		id: config.id,
		version: config.version ?? "1.0.0",
		build: config.build ?? 1,
		scheme: config.scheme ?? config.id,
		server: (config.server ?? "").replace(/\/$/, ""),
		languages,
		icon,
		iconBackground: colors.iconBackground,
		splash: { background: colors.background, darkBackground: colors.darkBackground },
		updates,
		media: {
			scanner,
			backgroundPlayback: config.media?.backgroundPlayback ?? false,
			recording: recordingReason(config.media?.recording),
		},
		android: { googleServicesFile },
		ios: { infoPlist: {}, entitlements: {}, privacyInfo: {}, ...config.ios },
	};
}

/** What iOS shows when the app asks for the microphone, or false when it does not record. */
function recordingReason(recording: boolean | string | undefined): string | false {
	if (typeof recording === "string") return recording;
	return recording ? "$(PRODUCT_NAME) records sound with the microphone." : false;
}
