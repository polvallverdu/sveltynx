import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Native modules",
	id: "dev.sveltynx.modules",
	scheme: "sveltynx-modules",
	// Where the released app finds its server. While developing it is this computer.
	server: process.env.MODULES_SERVER,
	icon: "icon.png",
	updates: true,
	// "google" or "google-bundled", to try the other readers of codes. The recording page records
	// the microphone. MODULES_BACKGROUND=true lets sound go on in the background, with the lock screen.
	media: {
		scanner: { android: process.env.MODULES_SCANNER },
		recording: true,
		backgroundPlayback: process.env.MODULES_BACKGROUND === "true",
	},
	// MODULES_SQLCIPHER=true gives the app the SQLite that can encrypt.
	sqlite: { useSQLCipher: process.env.MODULES_SQLCIPHER === "true" },
	// MapLibre needs no key. MODULES_MAPS=google tries Google's, with GOOGLE_MAPS_ANDROID_API_KEY set.
	// MODULES_MAPS_IOS=maplibre puts MapLibre in the iOS app instead of Apple's map.
	maps: {
		android: process.env.MODULES_MAPS ?? "maplibre",
		ios: process.env.MODULES_MAPS_IOS ?? "apple",
		userLocation: true,
	},
	// Google Play services, for the steps of the past. MODULES_PLAY_SERVICES=false leaves them out.
	sensors: { pedometerPlayServicesEnabled: process.env.MODULES_PLAY_SERVICES !== "false" },
	// The same, for what the user is doing.
	location: { motionActivityPlayServicesEnabled: process.env.MODULES_PLAY_SERVICES !== "false" },
	// What other apps can share with this one. @sveltynx/sharing gives it to the page.
	sharing: {
		ios: {
			activationRule: {
				supportsText: true,
				supportsWebUrlWithMaxCount: 1,
				supportsImageWithMaxCount: 1,
			},
		},
		android: {
			singleShareMimeTypes: ["text/plain", "image/*"],
			multipleShareMimeTypes: ["image/*"],
		},
	},
	// Home screen widgets and Live Activities, which src/lib/widgets.ts draws.
	widgets: {
		enablePushNotifications: process.env.MODULES_PUSH === "true",
		widgets: [
			{
				name: "Orders",
				displayName: "Order",
				description: "Where your order is",
				supportedFamilies: [
					"systemSmall",
					"systemMedium",
					"systemLarge",
					"accessoryRectangular",
					"accessoryInline",
					"accessoryCircular",
				],
			},
		],
	},
	// The google-services.json of your own Firebase project, to try notifications from a server.
	android: {
		googleServicesFile: process.env.MODULES_FIREBASE,
		// What @sveltynx/store-review opens where the Play Store cannot ask for a rating.
		playStoreUrl: "https://play.google.com/store/apps/details?id=dev.sveltynx.modules",
	},
});
