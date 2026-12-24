import { fail } from "@sveltejs/kit";
import { REASONS } from "#lib/publish.ts";
import { isCalm, visitorOf } from "#lib/server/limits.ts";
import { report } from "#lib/server/store.ts";
import type { Actions } from "./$types";

export const actions = {
	default: async ({ request, params, getClientAddress }) => {
		const address = getClientAddress();
		if (!(await isCalm(address))) return fail(429, { error: "Try again in a minute." });
		const reason = (await request.formData()).get("reason");
		if (!REASONS.some(({ value }) => value === reason)) {
			return fail(400, { error: "Say what is wrong with it." });
		}
		const done = await report(params.id, await visitorOf(address), String(reason));
		return done ? { sent: true } : fail(404, { error: "This hike is not here any more." });
	},
} satisfies Actions;
