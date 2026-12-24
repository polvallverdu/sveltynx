import { DurableObject } from "cloudflare:workers";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { clean } from "../src/lib/server/clean.ts";
import { connect } from "../src/lib/server/db.ts";

interface Env {
	DB: D1Database;
	PICTURES: R2Bucket;
}

/**
 * Turns a password into what is kept of it, with Better Auth's own scrypt. That takes about 50 ms of
 * work, on purpose, and a Worker on Cloudflare's free plan has 10 ms for a request. A Durable Object
 * has 30 seconds. It keeps nothing.
 */
export class Passwords extends DurableObject {
	hash(password: string): Promise<string> {
		return hashPassword(password);
	}
	verify(hash: string, password: string): Promise<boolean> {
		return verifyPassword({ hash, password });
	}
}

export default {
	/** SvelteKit's adapter makes a Worker without a cron trigger, so the cleaning is here. */
	async scheduled(_event, env) {
		console.log("Cleaned", await clean(connect(env.DB), env.PICTURES));
	},
} satisfies ExportedHandler<Env>;
