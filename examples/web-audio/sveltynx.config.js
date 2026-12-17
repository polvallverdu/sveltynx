import { defineConfig } from "@sveltynx/cli";

// Checks of @sveltynx/audio-api. An app of its own, because the sound engine is C++: building it
// takes minutes the first time, which the other examples do not need.
export default defineConfig({
	name: "Web Audio",
	id: "dev.sveltynx.webaudio",
	scheme: "sveltynx-webaudio",
	// Where the released app finds its server. While developing it is this computer.
	server: process.env.WEBAUDIO_SERVER,
});
