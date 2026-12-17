import { defineConfig } from "@sveltynx/cli";

export default defineConfig({
	name: "Native modules",
	id: "dev.sveltynx.modules",
	scheme: "sveltynx-modules",
	// Where the released app finds its server. While developing it is this computer.
	server: process.env.MODULES_SERVER,
	icon: "icon.png",
});
