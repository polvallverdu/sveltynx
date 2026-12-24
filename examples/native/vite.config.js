import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { sveltynx } from "@sveltynx/kit";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		sveltynx(),
		// The phone's build reads these too.
		sveltekit({
			adapter: adapter(),
			compilerOptions: { experimental: { async: true } },
			experimental: { remoteFunctions: true },
		}),
	],
});
