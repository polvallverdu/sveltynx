import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	// GALLERY_DESIGN=liquid-glass has Android's controls as glass from the start.
	design: { android: process.env.GALLERY_DESIGN },
	name: "Gallery",
	id: "dev.sveltynx.gallery",
	scheme: "sveltynx-gallery",
	// Where the released app finds its server. While developing it is this computer.
	server: process.env.GALLERY_SERVER,
	icon: "icon.png",
	splash: { background: "#ffffff", darkBackground: "#0a0a0a" },
	updates: true,
	// In the launcher of Android TV too, with a banner made of the icon and the name.
	android: { tv: true },
});
