import { bindings, defineConfig } from "cf/config";

/** The website on Cloudflare Workers. `bun run dev` has all of this on your own computer too. */
export default defineConfig({
	worker: {
		name: "sveltynx-trails",
		compatibilityDate: "2026-12-01",
		env: {
			// The published hikes: a file for each, and its photos.
			HIKES: bindings.r2({ name: "sveltynx-trails-hikes" }),
			// Which hikes there are, whose they are, and who published how much today. The `id` is of our
			// own database: write that of yours here.
			DB: bindings.d1({ name: "sveltynx-trails", id: "0634a9d7-b5dd-4bfe-bd0f-3bc0d39ff496" }),
			// Stops a script before it costs anything. store.ts has the limits for a day.
			BURSTS: bindings.rateLimit({ namespace: "7601", simple: { limit: 6, period: 60 } }),
		},
		// Your own domain, once it is in your Cloudflare account. Without one the website is at
		// sveltynx-trails.<your name>.workers.dev.
		domains: process.env.TRAILS_DOMAIN ? [process.env.TRAILS_DOMAIN] : [],
		previewUrls: false,
	},
});
