import adapter from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { sveltynx } from "@sveltynx/kit";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [sveltynx(), sveltekit({ adapter: adapter(), experimental: { remoteFunctions: true } })],
});
