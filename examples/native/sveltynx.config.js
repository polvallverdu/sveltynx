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
	// the microphone.
	media: { scanner: { android: process.env.MODULES_SCANNER }, recording: true },
	// The google-services.json of your own Firebase project, to try notifications from a server.
	android: { googleServicesFile: process.env.MODULES_FIREBASE },
});
