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
	macos: ["apple", false],
} as const;

const DESIGNS = {
	android: ["material", "glass", "liquid-glass", "drawn"],
	ios: ["system", "drawn"],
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

/** A picture of Android's adaptive icon, as `android.adaptiveIcon` of Expo has it. */
export interface AdaptiveIcon {
	/** A square PNG of at least 432 pixels. Android cuts off its outer third. */
	foregroundImage?: string;
	/** A color, such as `#ffffff`, behind the foreground. */
	backgroundColor?: string;
	/** A square PNG behind the foreground, in place of the color. */
	backgroundImage?: string;
	/**
	 * The shape that Android 13 and newer tint in the user's colors, as a PNG whose alpha is the
	 * shape. Without one, the foreground's shape is used. `false` leaves the icon out of the themes.
	 */
	monochromeImage?: string | false;
}

/** The icon on iOS 18 and newer, which the user can make dark or tinted. */
export type IosIcon = string | { light?: string; dark?: string; tinted?: string };

/** One action in the menu of the app's icon, as in `expo-quick-actions`. */
export interface QuickAction {
	id: string;
	title: string;
	/** Only iOS shows it. */
	subtitle?: string | null;
	/**
	 * The name of a picture of `quickActions.icons`, one of iOS's own (`"search"`, `"compose"`), or an
	 * SF Symbol on iOS, as `"symbol:magnifyingglass"`.
	 */
	icon?: string | null;
	/** What the app gets with the action. `href` is a page of the app. */
	params?: Record<string, number | string | boolean | null | undefined> | null;
}

/** A second icon that the user can choose in the app, as in `expo-alternate-app-icons`. */
export interface AlternateAppIcon {
	/** As `setAlternateAppIcon` takes it: letters and digits, starting with a capital. */
	name: string;
	ios?: IosIcon;
	android?: AdaptiveIcon;
}

export interface IosSharingConfig {
	activationRule?: ShareActivationRule;
	appGroupId?: string;
	extensionBundleIdentifier?: string;
}

/** Expo's names for the sizes of a widget. The `accessory` ones are on the iOS lock screen. */
export const WIDGET_FAMILIES = [
	"systemSmall",
	"systemMedium",
	"systemLarge",
	"accessoryCircular",
	"accessoryRectangular",
	"accessoryInline",
] as const;
export type WidgetFamily = (typeof WIDGET_FAMILIES)[number];

/** A widget of `@sveltynx/widgets`. `createWidget` takes the same name. */
export interface WidgetConfig {
	name: string;
	/** What the widget gallery calls it. The name without it. */
	displayName?: string;
	description?: string;
	/** The default is `["systemSmall", "systemMedium", "systemLarge"]`. */
	supportedFamilies?: WidgetFamily[];
	/** iOS: no margins around the layout, which then needs its own padding. */
	contentMarginsDisabled?: boolean;
	/** What Android's launcher gets, in dp and cells. `false`: the widget is only on iOS. */
	android?:
		| false
		| {
				minWidth?: number;
				minHeight?: number;
				minResizeWidth?: number;
				minResizeHeight?: number;
				targetCellWidth?: number;
				targetCellHeight?: number;
				resizeMode?: "none" | "horizontal" | "vertical" | "horizontal|vertical";
		  };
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
	/**
	 * The menu of the app's icon: these actions are there from the install, until the app sets its own
	 * with `@sveltynx/quick-actions`. The website's manifest lists those with a `params.href`.
	 */
	quickActions?: {
		actions?: QuickAction[];
		/**
		 * Pictures for the actions, by the name that `icon` gives. Names are small letters, digits and
		 * `_`. A file is a shape on a clear background; Android puts it on white, and on iOS it takes
		 * the color of the text. Android takes an adaptive icon too.
		 */
		icons?: Record<string, string | { foregroundImage: string; backgroundColor?: string }>;
	};
	/** Icons that the user can choose in the app, with `@sveltynx/alternate-app-icons`. */
	alternateAppIcons?: AlternateAppIcon[];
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
		 * The scanner for `@sveltynx/camera` on each platform. `false` disables scanning.
		 */
		scanner?:
			| false
			| { android?: AndroidScanner | false; ios?: "apple" | false; macos?: "apple" | false };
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
	/** For `@sveltynx/sqlite`. */
	sqlite?: {
		/**
		 * Puts the SQLite that can encrypt in the app, about 0.15 MB more. Then `encryptionKey` and
		 * `PRAGMA key` work, with files like those of SQLCipher 4. Expo's `useSQLCipher`.
		 */
		useSQLCipher?: boolean;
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
		/**
		 * Lets the Android app ask for the location in the background (`ACCESS_BACKGROUND_LOCATION`),
		 * and follow it after a reboot. Google Play asks why an app needs it.
		 */
		isAndroidBackgroundLocationEnabled?: boolean;
		/**
		 * The foreground service that `foregroundService` of `startLocationUpdatesAsync` starts. As in
		 * Expo, the same as `isAndroidBackgroundLocationEnabled` unless set.
		 */
		isAndroidForegroundServiceEnabled?: boolean;
		/** The `location` background mode on iOS, for `startLocationUpdatesAsync`. */
		isIosBackgroundLocationEnabled?: boolean;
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
	/** Home screen widgets and Live Activities, for apps that use `@sveltynx/widgets`. */
	widgets?: {
		/** The App Group the app shares with its widgets on iOS. The default is `group.<id>`. */
		groupIdentifier?: string;
		/** The iOS widget extension's id. The default is `<id>.widgets`. */
		bundleIdentifier?: string;
		/** Lets a server start and update Live Activities. It adds `aps-environment` on iOS. */
		enablePushNotifications?: boolean;
		/** iOS: Live Activities that are updated more often than every few minutes. */
		frequentUpdates?: boolean;
		widgets?: WidgetConfig[];
	};
	/**
	 * What draws the controls. On Android `material`, or after iOS `glass` or `liquid-glass`. On iOS
	 * `system`. `drawn` is with CSS on either, as on the website.
	 */
	design?: { android?: (typeof DESIGNS.android)[number]; ios?: (typeof DESIGNS.ios)[number] };
	android?: {
		/** The `google-services.json` of the app's Firebase project, for notifications from a server. */
		googleServicesFile?: string;
		/** The app's page in the Play Store. `@sveltynx/store-review` opens it. */
		playStoreUrl?: string;
		/**
		 * Lynx DevTool in the debug build, for its desktop app over USB. It makes the debug build about
		 * 110 MB bigger. A release build never has it.
		 */
		inspector?: boolean;
		/** The parts of the icon, in place of `icon` and `iconBackground`. */
		adaptiveIcon?: AdaptiveIcon;
		/**
		 * The app is in the launcher of Android TV and Google TV too. `banner` is a PNG of 320 by 180
		 * pixels there. Without one it is made from the icon and the name.
		 */
		tv?: boolean | { banner?: string };
		/**
		 * The size of the window when it first opens on a headset, Android XR or Meta Quest, in dp. The
		 * user can resize it.
		 */
		headset?: { width?: number; height?: number };
	};
	macos?: {
		/** The app's page in the Mac App Store. `@sveltynx/store-review` opens it. */
		appStoreUrl?: string;
		/** Adds or overrides native module settings and permission messages in the macOS Info.plist. */
		infoPlist?: Record<string, unknown>;
	};
	ios?: {
		/** Goes into Info.plist, over what the modules put there, such as `NSCameraUsageDescription`. */
		infoPlist?: Record<string, unknown>;
		entitlements?: Record<string, unknown>;
		/** Goes into Apple's privacy manifest, such as `NSPrivacyCollectedDataTypes`. */
		privacyInfo?: Record<string, unknown>;
		/** The app's page in the App Store. `@sveltynx/store-review` opens it. */
		appStoreUrl?: string;
		/**
		 * The icon, in place of `icon` on `iconBackground`: one PNG of 1024 pixels without
		 * transparency, or one for each look. Without them, an `icon` with transparency gives the dark
		 * look on a clear background and the tinted one in gray.
		 */
		icon?: IosIcon;
	};
}

export interface ResolvedConfig
	extends Required<
		Omit<
			Config,
			| "icon"
			| "splash"
			| "updates"
			| "media"
			| "sqlite"
			| "maps"
			| "sensors"
			| "sharing"
			| "android"
			| "ios"
			| "macos"
			| "widgets"
			| "quickActions"
			| "alternateAppIcons"
		>
	> {
	sqlite: { useSQLCipher: boolean };
	maps: {
		android: "google" | "maplibre";
		ios: "apple" | "maplibre";
		web: "maplibre" | "google";
		googleMapsApiKey: { android: string | undefined; web: string | undefined };
		userLocation: string | false;
	};
	sensors: { pedometerPlayServicesEnabled: boolean };
	location: {
		motionActivityPlayServicesEnabled: boolean;
		isAndroidBackgroundLocationEnabled: boolean;
		isAndroidForegroundServiceEnabled: boolean;
		isIosBackgroundLocationEnabled: boolean;
	};
	sharing: {
		ios?: Required<IosSharingConfig>;
		android: { singleShareMimeTypes: string[]; multipleShareMimeTypes: string[] };
	};
	updates: { runtimeVersion?: string } | undefined;
	widgets: {
		groupIdentifier: string;
		bundleIdentifier: string;
		enablePushNotifications: boolean;
		frequentUpdates: boolean;
		widgets: (Required<Omit<WidgetConfig, "android">> & {
			android: Exclude<WidgetConfig["android"], undefined>;
		})[];
	};
	media: {
		scanner: { android: AndroidScanner | false; ios: "apple" | false; macos: "apple" | false };
		backgroundPlayback: boolean;
		recording: string | false;
	};
	design: Required<NonNullable<Config["design"]>>;
	android: {
		googleServicesFile: string | undefined;
		playStoreUrl: string | undefined;
		inspector: boolean;
		adaptiveIcon: AdaptiveIcon | undefined;
		/** False when the app is not on TVs. */
		tv: false | { banner: string | undefined };
		headset: { width: number; height: number } | undefined;
	};
	macos: { infoPlist: Record<string, unknown>; appStoreUrl: string | undefined };
	ios: Required<Omit<NonNullable<Config["ios"]>, "appStoreUrl" | "icon">> & {
		appStoreUrl: string | undefined;
		icon: { light?: string; dark?: string; tinted?: string } | undefined;
	};
	quickActions: {
		actions: QuickAction[];
		icons: Record<string, { foregroundImage: string; backgroundColor?: string; glyph: boolean }>;
	};
	alternateAppIcons: {
		name: string;
		ios: { light?: string; dark?: string; tinted?: string } | undefined;
		android: AdaptiveIcon | undefined;
	}[];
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
		["macos.appStoreUrl", config.macos?.appStoreUrl],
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
			? { android: false, ios: false, macos: false }
			: {
					android: chosen?.android ?? "zxing",
					ios: chosen?.ios ?? "apple",
					macos: chosen?.macos ?? "apple",
				};
	for (const platform of ["android", "ios", "macos"] as const) {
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
	const widgets = resolveWidgets(config, iosId, file);
	const picture = (what: string, name: string | undefined) => {
		if (name === undefined) return undefined;
		const full = path.resolve(root, name);
		if (!full.endsWith(".png") && !full.endsWith(".PNG"))
			throw new Error(`${what} in ${file} has to be a PNG`);
		if (!fs.existsSync(full))
			throw new Error(`${file} names ${full} for ${what}, which is not there`);
		return full;
	};
	const hex = (what: string, color: string | undefined) => {
		if (color !== undefined && !/^#[\da-f]{6}$/i.test(color))
			throw new Error(`${what} in ${file} must look like #ff3e00`);
		return color;
	};
	const adaptive = (what: string, icon: AdaptiveIcon | undefined): AdaptiveIcon | undefined =>
		icon && {
			foregroundImage: picture(`${what}.foregroundImage`, icon.foregroundImage),
			backgroundColor: hex(`${what}.backgroundColor`, icon.backgroundColor),
			backgroundImage: picture(`${what}.backgroundImage`, icon.backgroundImage),
			monochromeImage:
				icon.monochromeImage === false
					? false
					: picture(`${what}.monochromeImage`, icon.monochromeImage),
		};
	const iosIcon = (what: string, icon: IosIcon | undefined) => {
		if (icon === undefined) return undefined;
		const looks = typeof icon === "string" ? { light: icon } : icon;
		return {
			light: picture(`${what}.light`, looks.light),
			dark: picture(`${what}.dark`, looks.dark),
			tinted: picture(`${what}.tinted`, looks.tinted),
		};
	};
	const icon = picture("icon", config.icon);
	const quickIcons: ResolvedConfig["quickActions"]["icons"] = {};
	for (const [name, icon] of Object.entries(config.quickActions?.icons ?? {})) {
		// Android's resources and iOS's assets both take the name.
		if (!/^[a-z][a-z0-9_]*$/.test(name) || RESERVED_ICONS.includes(name)) {
			throw new Error(
				`"${name}" in quickActions.icons in ${file} cannot be a name: use small letters, digits and _, and no word of Java`,
			);
		}
		const what = `quickActions.icons.${name}`;
		quickIcons[name] =
			typeof icon === "string"
				? { foregroundImage: picture(what, icon) as string, glyph: true }
				: {
						foregroundImage: picture(`${what}.foregroundImage`, icon.foregroundImage) as string,
						backgroundColor: hex(`${what}.backgroundColor`, icon.backgroundColor),
						glyph: false,
					};
	}
	const actions = config.quickActions?.actions ?? [];
	const ids = new Set<string>();
	for (const action of actions) {
		if (!action.id || !action.title)
			throw new Error(`Each of quickActions.actions in ${file} needs an id and a title`);
		if (ids.has(action.id))
			throw new Error(`quickActions.actions in ${file} has the id "${action.id}" twice`);
		ids.add(action.id);
	}
	const names = new Set<string>();
	const alternateAppIcons = (config.alternateAppIcons ?? []).map((icon, i) => {
		const what = `alternateAppIcons[${i}]`;
		if (!/^[A-Z][A-Za-z0-9]*$/.test(icon.name ?? "") || icon.name === "Default") {
			throw new Error(
				`${what}.name in ${file} has to be letters and digits that start with a capital, such as "Dark", and not "Default"`,
			);
		}
		if (names.has(icon.name))
			throw new Error(`${file} has the alternate icon "${icon.name}" twice`);
		names.add(icon.name);
		if (!icon.ios && !icon.android)
			throw new Error(`${what} in ${file} needs a picture for ios or android`);
		return {
			name: icon.name,
			ios: iosIcon(`${what}.ios`, icon.ios),
			android: adaptive(`${what}.android`, icon.android),
		};
	});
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
		widgets,
		media: {
			scanner,
			backgroundPlayback: config.media?.backgroundPlayback ?? false,
			recording: recordingReason(config.media?.recording),
		},
		sqlite: { useSQLCipher: config.sqlite?.useSQLCipher === true },
		maps,
		sensors: {
			pedometerPlayServicesEnabled: config.sensors?.pedometerPlayServicesEnabled === true,
		},
		location: {
			motionActivityPlayServicesEnabled:
				config.location?.motionActivityPlayServicesEnabled === true,
			isAndroidBackgroundLocationEnabled:
				config.location?.isAndroidBackgroundLocationEnabled === true,
			isAndroidForegroundServiceEnabled:
				config.location?.isAndroidForegroundServiceEnabled ??
				config.location?.isAndroidBackgroundLocationEnabled === true,
			isIosBackgroundLocationEnabled: config.location?.isIosBackgroundLocationEnabled === true,
		},
		sharing: {
			...(shareExtension && { ios: shareExtension }),
			android: {
				singleShareMimeTypes: shares.singleShareMimeTypes ?? [],
				multipleShareMimeTypes: shares.multipleShareMimeTypes ?? [],
			},
		},
		design: designOf(config.design, file),
		android: {
			googleServicesFile,
			playStoreUrl: config.android?.playStoreUrl,
			inspector: config.android?.inspector === true,
			adaptiveIcon: adaptive("android.adaptiveIcon", config.android?.adaptiveIcon),
			tv: tvOf(config.android?.tv, (name) => picture("android.tv.banner", name)),
			headset: headsetOf(config.android?.headset, file),
		},
		macos: { infoPlist: config.macos?.infoPlist ?? {}, appStoreUrl: config.macos?.appStoreUrl },
		ios: {
			infoPlist: {},
			entitlements: {},
			privacyInfo: {},
			appStoreUrl: undefined,
			...config.ios,
			icon: iosIcon("ios.icon", config.ios?.icon),
		},
		quickActions: { actions, icons: quickIcons },
		alternateAppIcons,
	};
}

function tvOf(
	tv: NonNullable<Config["android"]>["tv"],
	picture: (name: string | undefined) => string | undefined,
): ResolvedConfig["android"]["tv"] {
	if (!tv) return false;
	return { banner: picture(tv === true ? undefined : tv.banner) };
}

/**
 * The window's first size where the config gives only one side, and on Meta Quest without one: what
 * Meta advises. Without one Android XR opens 1024 by 720 dp, and Quest 400 by 640 dp.
 */
export const HEADSET_WINDOW = { width: 1024, height: 640 };

function headsetOf(
	headset: NonNullable<Config["android"]>["headset"],
	file: string,
): ResolvedConfig["android"]["headset"] {
	if (!headset) return undefined;
	const size = { ...HEADSET_WINDOW, ...headset };
	for (const side of ["width", "height"] as const) {
		const value = size[side];
		if (!Number.isInteger(value) || value < 200 || value > 4000)
			throw new Error(
				`android.headset.${side} in ${file} must be a whole number of dp, from 200 to 4000`,
			);
	}
	return size;
}

/** Names that the app's own pictures have already, and words of Java, which Android refuses. */
const RESERVED_ICONS = [
	...["ic_launcher", "ic_launcher_round", "sveltynx_icon"],
	..."abstract assert boolean break byte case catch char class const continue default do double else enum extends false final finally float for goto if implements import instanceof int interface long native new null package private protected public return short static strictfp super switch synchronized this throw throws transient true try void volatile while".split(
		" ",
	),
];

/** What iOS shows when the app asks for the microphone, or false when it does not record. */
function recordingReason(recording: boolean | string | undefined): string | false {
	if (typeof recording === "string") return recording;
	return recording ? "$(PRODUCT_NAME) records sound with the microphone." : false;
}

function designOf(design: Config["design"], file: string): ResolvedConfig["design"] {
	const chosen = { android: design?.android ?? "material", ios: design?.ios ?? "system" } as const;
	for (const platform of ["android", "ios"] as const) {
		const known: readonly string[] = DESIGNS[platform];
		if (!known.includes(chosen[platform]))
			throw new Error(
				`design.${platform} in ${file} is "${chosen[platform]}". Choose one of ${known.join(", ")}`,
			);
	}
	return chosen;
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

function resolveWidgets(config: Config, iosId: string, file: string): ResolvedConfig["widgets"] {
	const options = config.widgets ?? {};
	const groupIdentifier = options.groupIdentifier ?? `group.${iosId}`;
	if (!/^group\.[a-z0-9.-]+$/i.test(groupIdentifier)) {
		throw new Error(
			`widgets.groupIdentifier in ${file} must be an app group identifier, such as group.${iosId}`,
		);
	}
	const bundleIdentifier = options.bundleIdentifier ?? `${iosId}.widgets`;
	if (
		!bundleIdentifier.startsWith(`${iosId}.`) ||
		!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(bundleIdentifier)
	) {
		throw new Error(`widgets.bundleIdentifier in ${file} must start with ${iosId}.`);
	}
	const seen = new Set<string>();
	const widgets = (options.widgets ?? []).map((widget) => {
		if (!/^[A-Za-z]\w*$/.test(widget.name ?? "")) {
			throw new Error(
				`"${widget.name}" in widgets.widgets in ${file} is not a widget name. Use letters, digits and _`,
			);
		}
		if (seen.has(widget.name)) throw new Error(`${file} has two widgets named "${widget.name}"`);
		seen.add(widget.name);
		const families = widget.supportedFamilies ?? ["systemSmall", "systemMedium", "systemLarge"];
		for (const family of families) {
			if (!(WIDGET_FAMILIES as readonly string[]).includes(family)) {
				throw new Error(
					`"${family}" of the widget ${widget.name} in ${file} is not one of ${WIDGET_FAMILIES.join(", ")}`,
				);
			}
		}
		if (!families.length)
			throw new Error(`The widget ${widget.name} in ${file} has no supportedFamilies`);
		return {
			name: widget.name,
			displayName: widget.displayName ?? widget.name,
			description: widget.description ?? "",
			supportedFamilies: [...families],
			contentMarginsDisabled: widget.contentMarginsDisabled ?? false,
			// Android has only the home screen's sizes.
			android: families.some((family) => family.startsWith("system"))
				? (widget.android ?? {})
				: false,
		};
	});
	return {
		groupIdentifier,
		bundleIdentifier,
		enablePushNotifications: options.enablePushNotifications ?? false,
		frequentUpdates: options.frequentUpdates ?? false,
		widgets,
	};
}
