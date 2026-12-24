import { bindings, defineConfig, exports, triggers } from "cf/config";
import { DATABASE_ID } from "../cloudflare.config.ts";
import * as entrypoint from "./index.ts" with { type: "cf-worker" };

/** A second, small Worker for what the website's cannot do: see `index.ts`. */
export default defineConfig({
	worker: {
		name: "sveltynx-notes-helper",
		entrypoint,
		compatibilityDate: "2026-12-01",
		// Nobody can ask it anything from outside.
		workersDev: false,
		env: {
			DB: bindings.d1({ name: "sveltynx-notes", id: DATABASE_ID }),
			PICTURES: bindings.r2({ name: "sveltynx-notes-pictures" }),
		},
		exports: { Passwords: exports.durableObject({ storage: "sqlite" }) },
		// Each hour, so that there is little to do each time.
		triggers: [triggers.scheduled({ schedule: "17 * * * *" })],
		observability: { enabled: true },
	},
});
