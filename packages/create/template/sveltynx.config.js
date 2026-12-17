import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "__NAME__",
	id: "__ID__",
	// "__SCHEME__://about" opens the app on that page.
	scheme: "__SCHEME__",
	icon: "icon.png",
	splash: { background: "#ffffff", darkBackground: "#0a0a0a" },
	// The released app asks your website for its data. Put its address here before a release.
	// server: "https://example.com",
	// Installed apps then take new pages from the website, without the store.
	// updates: true,
});
