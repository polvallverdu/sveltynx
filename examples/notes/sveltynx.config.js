import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Notes",
	id: "dev.sveltynx.notes",
	scheme: "sveltynx-notes",
	// Where the released app finds its server. While developing it is this computer.
	server: process.env.NOTES_SERVER,
	icon: "icon.png",
	splash: { background: "#ffffff", darkBackground: "#0a0a0a" },
	updates: true,
});
