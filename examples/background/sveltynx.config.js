import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Background",
	id: "dev.sveltynx.background",
	scheme: "sveltynx-background",
	icon: "icon.png",
	location: {
		isAndroidBackgroundLocationEnabled: true,
		isAndroidForegroundServiceEnabled: true,
		isIosBackgroundLocationEnabled: true,
	},
	// A push with `content-available: 1` runs the task "push".
	ios: { infoPlist: { UIBackgroundModes: ["remote-notification"] } },
});
