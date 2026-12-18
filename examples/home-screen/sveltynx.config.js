import { defineConfig } from "@sveltynx/cli";

// Checks of what the app offers on the home screen: the menu of its icon, shortcuts pinned there,
// and icons that the user chooses. An app of its own, as they change the app's manifest.
export default defineConfig({
	name: "Home screen",
	id: "dev.sveltynx.homescreen",
	scheme: "sveltynx-homescreen",
	server: process.env.HOMESCREEN_SERVER,
	// A house on a clear background: Android cuts the outer third, and its shape is the themed icon.
	icon: "icon.png",
	iconBackground: "#fff4ec",
	quickActions: {
		// There from the install, until the app sets its own.
		actions: [
			{
				id: "new",
				title: "New note",
				subtitle: "Start writing",
				icon: "add_note",
				params: { href: "/new" },
			},
			{ id: "search", title: "Search", icon: "find", params: { href: "/search", from: "static" } },
		],
		icons: {
			add_note: "icons/add_note.png",
			find: "icons/find.png",
			dot: { foregroundImage: "icons/dot.png", backgroundColor: "#ffd6c2" },
		},
	},
	alternateAppIcons: [
		{
			name: "Night",
			android: { foregroundImage: "icons/night-foreground.png", backgroundColor: "#1c1c3a" },
		},
		{
			name: "Mint",
			ios: "icons/mint-ios.png",
			android: {
				foregroundImage: "icons/mint-foreground.png",
				backgroundColor: "#26a67d",
				monochromeImage: false,
			},
		},
	],
});
