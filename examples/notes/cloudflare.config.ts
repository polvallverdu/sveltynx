import { bindings, defineConfig } from "cf/config";

/** Of our own database. The id that `cf d1 create` prints for yours goes here. */
export const DATABASE_ID = "8c47391b-709e-47cf-a01d-21449495b0a7";

/** Set it to `true` for a login with GitHub, once both of its secrets are there: see the README. */
const HAS_GITHUB = false;

/**
 * What the website uses at Cloudflare. On your own computer all of it is imitated, and the ids mean
 * nothing. To put it on your account, read "On Cloudflare" in the README.
 */
export default defineConfig({
	worker: {
		name: "sveltynx-notes",
		compatibilityDate: "2026-12-01",
		// Your own domain, once it is in your Cloudflare account. Without one the website is at
		// sveltynx-notes.<your name>.workers.dev.
		domains: process.env.NOTES_DOMAIN ? [process.env.NOTES_DOMAIN] : [],
		previewUrls: false,
		env: {
			DB: bindings.d1({ name: "sveltynx-notes", id: DATABASE_ID }),
			PICTURES: bindings.r2({ name: "sveltynx-notes-pictures" }),
			// Makes photos smaller.
			IMAGES: bindings.images(),
			// How often one visitor can ask for something in a minute, sign in, and add a picture. The
			// numbers in `namespace` have to be the only ones of their kind in your account.
			REQUESTS: bindings.rateLimit({ namespace: "7401", simple: { limit: 300, period: 60 } }),
			SIGN_INS: bindings.rateLimit({ namespace: "7402", simple: { limit: 10, period: 60 } }),
			UPLOADS: bindings.rateLimit({ namespace: "7403", simple: { limit: 20, period: 60 } }),
			// Turns passwords into what is kept of them. It is in the other Worker: see `helper/`.
			PASSWORDS: bindings.durableObject({
				worker: "sveltynx-notes-helper",
				exportName: "Passwords",
			}),
			BETTER_AUTH_SECRET: bindings.secret(),
			GITHUB_CLIENT_ID: HAS_GITHUB && bindings.secret(),
			GITHUB_CLIENT_SECRET: HAS_GITHUB && bindings.secret(),
		},
		observability: { enabled: true },
	},
});
