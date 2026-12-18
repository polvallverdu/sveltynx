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

export type ShareActivationRule =
	| string
	| {
			supportsText?: boolean;
			supportsWebUrlWithMaxCount?: number;
			supportsImageWithMaxCount?: number;
			supportsMovieWithMaxCount?: number;
			supportsFileWithMaxCount?: number;
			supportsWebPageWithMaxCount?: number;
			supportsAttachmentsWithMaxCount?: number;
	  };

export interface IosSharingConfig {
	activationRule?: ShareActivationRule;
	appGroupId?: string;
	extensionBundleIdentifier?: string;
}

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
	/** What `@sveltynx/maps` draws with on each platform. */
	maps?: {
		/** `"google"` (default) needs a key and billing. `"maplibre"` needs neither. */
		android?: "google" | "maplibre";
		/** `"apple"` (default) or `"maplibre"`. */
		ios?: "apple" | "maplibre";
		/** `"maplibre"` (default) or `"google"`, which needs a key and billing. */
		web?: "maplibre" | "google";
		/**
		 * Google's keys. Read them from the environment, as they must not be in the repository. Without
		 * them the build reads `GOOGLE_MAPS_ANDROID_API_KEY` and `GOOGLE_MAPS_WEB_API_KEY`.
		 */
		googleMapsApiKey?: { android?: string; web?: string };
		/** Maps show the user's dot, so the app asks for the location. iOS shows the text given here. */
		userLocation?: boolean | string;
	};
	sensors?: {
		/**
		 * Puts Google Play services in the Android app, which `Pedometer.getStepCountAsync` of
		 * `@sveltynx/sensors` needs there. Expo's `pedometerPlayServicesEnabled`.
		 */
		pedometerPlayServicesEnabled?: boolean;
	};
	location?: {
		/**
		 * Puts Google Play services and the permission `ACTIVITY_RECOGNITION` in the Android app, which
		 * `watchMotionActivityAsync` of `@sveltynx/location` needs there.
		 */
		motionActivityPlayServicesEnabled?: boolean;
	};
	/** What other apps can share with this one, as expo-sharing's plugin has it. */
	sharing?: {
		ios?: IosSharingConfig;
		android?: {
			/**
			 * The kinds of one file or text that the app takes, such as `["text/plain", "image/*"]`. It
			 * shows in the share sheet only with one of these or `multipleShareMimeTypes`.
			 */
			singleShareMimeTypes?: string[];
			/** The kinds of several files at once, such as `["image/*"]`. */
			multipleShareMimeTypes?: string[];
		};
	};
	android?: {
		/** The `google-services.json` of the app's Firebase project, for notifications from a server. */
		googleServicesFile?: string;
		/** The app's page in the Play Store. `@sveltynx/store-review` opens it. */
		playStoreUrl?: string;
	};
	ios?: {
		/** Goes into Info.plist, over what the modules put there, such as `NSCameraUsageDescription`. */
		infoPlist?: Record<string, unknown>;
		entitlements?: Record<string, unknown>;
		/** Goes into Apple's privacy manifest, such as `NSPrivacyCollectedDataTypes`. */
		privacyInfo?: Record<string, unknown>;
		/** The app's page in the App Store. `@sveltynx/store-review` opens it. */
		appStoreUrl?: string;
	};
}

export interface ResolvedConfig
	extends Required<
		Omit<
			Config,
			"icon" | "splash" | "updates" | "media" | "maps" | "sensors" | "sharing" | "android" | "ios"
		>
	> {
	maps: {
		android: "google" | "maplibre";
		ios: "apple" | "maplibre";
		web: "maplibre" | "google";
		googleMapsApiKey: { android: string | undefined; web: string | undefined };
		userLocation: string | false;
	};
	sensors: { pedometerPlayServicesEnabled: boolean };
	location: { motionActivityPlayServicesEnabled: boolean };
	sharing: {
		ios?: Required<IosSharingConfig>;
		android: { singleShareMimeTypes: string[]; multipleShareMimeTypes: string[] };
	};
	updates: { runtimeVersion?: string } | undefined;
	media: {
		scanner: { android: AndroidScanner | false; ios: "apple" | false };
		backgroundPlayback: boolean;
		recording: string | false;
	};
	android: { googleServicesFile: string | undefined; playStoreUrl: string | undefined };
	ios: Required<Omit<NonNullable<Config["ios"]>, "appStoreUrl">> & {
		appStoreUrl: string | undefined;
	};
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
	for (const [name, url] of [
		["android.playStoreUrl", config.android?.playStoreUrl],
		["ios.appStoreUrl", config.ios?.appStoreUrl],
	]) {
		if (url !== undefined && !URL.canParse(url)) {
			throw new Error(`${name} in ${file} is not an address, such as https://...`);
		}
	}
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
	const maps = mapsOf(config.maps, file);
	const shares = config.sharing?.android ?? {};
	for (const key of ["singleShareMimeTypes", "multipleShareMimeTypes"] as const) {
		for (const type of shares[key] ?? []) {
			if (!/^([\w.+-]+|\*)\/([\w.+-]+|\*)$/.test(type)) {
				throw new Error(
					`"${type}" in sharing.android.${key} in ${file} is not a mime type, such as image/*`,
				);
			}
		}
	}
	const iosSharing = config.sharing?.ios;
	const iosId = config.id.replaceAll("_", "-");
	const shareExtension = iosSharing && {
		appGroupId: iosSharing.appGroupId ?? `group.${iosId}`,
		extensionBundleIdentifier:
			iosSharing.extensionBundleIdentifier ?? `${iosId}.expo-sharing-extension`,
		activationRule: iosSharing.activationRule ?? {
			supportsText: true,
			supportsWebUrlWithMaxCount: 1,
		},
	};
	if (shareExtension) {
		if (!/^group\.[a-z0-9.-]+$/i.test(shareExtension.appGroupId)) {
			throw new Error(`sharing.ios.appGroupId in ${file} must be an app group identifier`);
		}
		const id = shareExtension.extensionBundleIdentifier;
		if (!id.startsWith(`${iosId}.`) || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(id)) {
			throw new Error(`sharing.ios.extensionBundleIdentifier in ${file} must start with ${iosId}.`);
		}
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
		maps,
		sensors: {
			pedometerPlayServicesEnabled: config.sensors?.pedometerPlayServicesEnabled === true,
		},
		location: {
			motionActivityPlayServicesEnabled:
				config.location?.motionActivityPlayServicesEnabled === true,
		},
		sharing: {
			...(shareExtension && { ios: shareExtension }),
			android: {
				singleShareMimeTypes: shares.singleShareMimeTypes ?? [],
				multipleShareMimeTypes: shares.multipleShareMimeTypes ?? [],
			},
		},
		android: { googleServicesFile, playStoreUrl: config.android?.playStoreUrl },
		ios: {
			infoPlist: {},
			entitlements: {},
			privacyInfo: {},
			appStoreUrl: undefined,
			...config.ios,
		},
	};
}

/** What iOS shows when the app asks for the microphone, or false when it does not record. */
function recordingReason(recording: boolean | string | undefined): string | false {
	if (typeof recording === "string") return recording;
	return recording ? "$(PRODUCT_NAME) records sound with the microphone." : false;
}

const MAPS = {
	android: ["google", "maplibre"],
	ios: ["apple", "maplibre"],
	web: ["maplibre", "google"],
} as const;

/** Checks the maps' choices. The key is checked where a build needs it, as most apps have no map. */
function mapsOf(maps: Config["maps"], file: string): ResolvedConfig["maps"] {
	const chosen = {
		android: maps?.android ?? "google",
		ios: maps?.ios ?? "apple",
		web: maps?.web ?? "maplibre",
	};
	for (const platform of ["android", "ios", "web"] as const) {
		const known: readonly string[] = MAPS[platform];
		if (known.includes(chosen[platform])) continue;
		const names = known.map((one) => JSON.stringify(one)).join(" or ");
		throw new Error(`maps.${platform} in ${file} has to be ${names}`);
	}
	const reason = maps?.userLocation;
	return {
		...chosen,
		googleMapsApiKey: {
			android: maps?.googleMapsApiKey?.android ?? process.env.GOOGLE_MAPS_ANDROID_API_KEY,
			web: maps?.googleMapsApiKey?.web ?? process.env.GOOGLE_MAPS_WEB_API_KEY,
		},
		userLocation:
			typeof reason === "string"
				? reason
				: reason
					? "$(PRODUCT_NAME) shows where you are on the map."
					: false,
	};
}

/** What stops an Android build that chose Google's map without a key. */
export const MISSING_GOOGLE_MAPS_KEY =
	'maps.android is "google", which needs a key from Google Cloud: set GOOGLE_MAPS_ANDROID_API_KEY or maps.googleMapsApiKey.android in sveltynx.config.js, or choose maps.android "maplibre", which needs none';
