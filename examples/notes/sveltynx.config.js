import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Notes",
	id: "dev.sveltynx.notes",
	// "sveltynx-notes://notes/new" starts a note.
	scheme: "sveltynx-notes",
	// The address of the website, for a released app. Development finds it by itself.
	server: process.env.NOTES_SERVER,
	icon: "icon.png",
	iconBackground: "#ffef5c",
	splash: { background: "#ffef5c", darkBackground: "#ffef5c" },
	// A long press on the app's icon.
	quickActions: {
		actions: [{ id: "new", title: "New note", icon: "pen", params: { href: "/notes/new" } }],
		icons: { pen: { foregroundImage: "icon.png", backgroundColor: "#ffef5c" } },
	},
	ios: {
		infoPlist: {
			NSCameraUsageDescription: "Notes puts the photos that you take in your note.",
		},
	},
});
