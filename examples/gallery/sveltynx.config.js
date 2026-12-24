import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Gallery",
	id: "dev.sveltynx.gallery",
	scheme: "sveltynx-gallery",
	// Where the released app finds its server. While developing it is this computer.
	server: process.env.GALLERY_SERVER,
	icon: "icon.png",
	splash: { background: "#ffffff", darkBackground: "#0a0a0a" },
	updates: true,
});
