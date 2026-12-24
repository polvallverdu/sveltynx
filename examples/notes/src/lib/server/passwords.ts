import { env } from "cloudflare:workers";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import type { Passwords } from "../../../helper/index.ts";

/** Several can sign in at the same time, as each of the helper's objects does one thing at once. */
const OBJECTS = 8;
const objects = () => env.PASSWORDS as unknown as DurableObjectNamespace<Passwords>;
const helper = () => objects().getByName(String(Math.floor(Math.random() * OBJECTS)));

/**
 * The helper does the work, as a Worker on the free plan has no time for it: see `helper/index.ts`. On
 * your own computer it does not run, and this Worker can do it.
 */
async function withHelper<Answer>(ask: () => Promise<Answer>, alone: () => Promise<Answer>) {
	try {
		return await ask();
	} catch (error) {
		console.warn("The helper does not answer, so the password is checked here.", String(error));
		return alone();
	}
}

export const hash = (password: string) =>
	withHelper(
		() => helper().hash(password),
		() => hashPassword(password),
	);

export const verify = ({ hash, password }: { hash: string; password: string }) =>
	withHelper(
		() => helper().verify(hash, password),
		() => verifyPassword({ hash, password }),
	);
