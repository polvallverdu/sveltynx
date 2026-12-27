import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Trails",
	id: "dev.sveltynx.trails",
	// "trails://hikes/ratera" opens the app on that hike.
	scheme: "trails",
	// Where hikes are published: the address of this app's website. Development finds it by itself.
	server: process.env.TRAILS_SERVER,
	icon: "icon.png",
	iconBackground: "#ffcb05",
	splash: { background: "#ffcb05", darkBackground: "#111513" },
	// MapLibre needs no key, and draws the app's own map style on every platform.
	maps: { android: "maplibre", ios: "maplibre", web: "maplibre" },
	// A hike is recorded with the phone in the pocket. "While using the app" is enough for that.
	location: { isAndroidForegroundServiceEnabled: true, isIosBackgroundLocationEnabled: true },
	widgets: {
		widgets: [
			{
				name: "Week",
				displayName: "This week",
				description: "How far you walked in the last seven days",
				supportedFamilies: ["systemSmall", "systemMedium"],
			},
		],
	},
	// A long press on the app's icon.
	quickActions: {
		actions: [{ id: "start", title: "Start a hike", icon: "hike", params: { href: "/record" } }],
		icons: { hike: { foregroundImage: "icon.png", backgroundColor: "#ffcb05" } },
	},
	media: { recording: "Trails records your voice notes along the way." },
	// In the launcher of Google TV too, where the remote does everything.
	android: { tv: true },
	ios: {
		infoPlist: {
			NSCameraUsageDescription: "Trails pins your photos to the map.",
			NSLocationWhenInUseUsageDescription: "Trails draws your route while you record a hike.",
		},
	},
});
