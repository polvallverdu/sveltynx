import { defineEnvVars } from "@sveltejs/kit/env";
import * as v from "valibot";
import { building } from "$app/env";

const secret = v.pipe(v.string(), v.minLength(32, "make one with: openssl rand -base64 32"));

export const variables = defineEnvVars({
	/** Signs the cookies. Whoever knows it can be anyone. */
	BETTER_AUTH_SECRET: {
		description: "Signs the cookies",
		schema: building ? v.optional(secret) : secret,
	},
	/** With both of these, GitHub is a way to sign in. */
	GITHUB_CLIENT_ID: { description: "Of a GitHub OAuth app", schema: v.optional(v.string()) },
	GITHUB_CLIENT_SECRET: { description: "Of a GitHub OAuth app", schema: v.optional(v.string()) },
});
