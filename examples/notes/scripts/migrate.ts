/**
 * Brings the database up to date with `migrations/`: the one on this computer, or with `--remote` the
 * one at Cloudflare. It also makes the secret for this computer, the first time.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATABASE_ID } from "../cloudflare.config.ts";

const root = path.resolve(import.meta.dirname, "..");
const isRemote = process.argv.includes("--remote");
const env = path.join(root, ".env");
if (!isRemote && !fs.existsSync(env)) {
	fs.writeFileSync(env, `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64")}\n`);
}
const args = [
	"d1",
	"migrations",
	"apply",
	DATABASE_ID,
	...(isRemote ? [] : ["--local", "--quiet"]),
];
const { status } = spawnSync(path.join(root, "node_modules/.bin/cf"), args, {
	cwd: root,
	stdio: isRemote ? "inherit" : ["ignore", "ignore", "inherit"],
});
process.exit(status ?? 1);
