import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Trails",
	id: "dev.sveltynx.trails",
	// "trails://hikes/ratera" opens the app on that hike.
	scheme: "trails",
	icon: "icon.png",
	iconBackground: "#ffcb05",
	splash: { background: "#ffcb05", darkBackground: "#111513" },
	// MapLibre needs no key, and draws the app's own map style on every platform.
	maps: { android: "maplibre", ios: "maplibre", web: "maplibre" },
	ios: {
		infoPlist: {
			NSLocationWhenInUseUsageDescription: "Trails draws your route while you record a hike.",
		},
	},
});
