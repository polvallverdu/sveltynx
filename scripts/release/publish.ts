/**
 * Publishes every package whose version is not on the registry yet.
 *
 * Each package is packed with `bun pm pack`, which writes the real versions in place of
 * `workspace:` and `catalog:`, and the tarball is published with `npm publish`. npm, not bun, does
 * the publishing because only npm does trusted publishing: in the Release workflow it proves who
 * it is to npm with GitHub's OIDC token, so no npm token is stored anywhere, and adds provenance.
 * See `setup-npm.ts` for the one-time setup on npmjs.com.
 *
 * `--registry <url>` (or `NPM_CONFIG_REGISTRY`) publishes somewhere other than npm, such as a local
 * Verdaccio for a rehearsal. `--dry-run` packs each package and publishes nothing.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { $ } from "bun";
import { publishablePackages } from "./packages.ts";

const { values } = parseArgs({
	options: { "dry-run": { type: "boolean" }, registry: { type: "string" } },
});
const dryRun = values["dry-run"] ?? false;
const registry = (
	values.registry ??
	process.env.NPM_CONFIG_REGISTRY ??
	process.env.npm_config_registry ??
	"https://registry.npmjs.org"
).replace(/\/$/, "");

const packages = await publishablePackages();
const tarballs = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-publish-"));

console.log(`Publishing to ${registry}${dryRun ? " (dry run)" : ""}`);
let published = 0;
try {
	for (const { folder, manifest } of packages) {
		const id = `${manifest.name}@${manifest.version}`;
		const response = await fetch(
			`${registry}/${manifest.name.replace("/", "%2F")}/${manifest.version}`,
		);
		if (response.ok) {
			console.log(`${id} is already published`);
			continue;
		}
		if (response.status !== 404) {
			throw new Error(`${registry} answered ${response.status} for ${id}`);
		}
		const before = new Set(fs.readdirSync(tarballs));
		await $`bun pm pack --destination ${tarballs} --quiet`.cwd(folder);
		const tarball = fs.readdirSync(tarballs).find((file) => !before.has(file));
		if (!tarball) throw new Error(`bun pm pack made no tarball for ${id}`);
		await $`npm publish ${path.join(tarballs, tarball)} --access public --registry ${registry} ${dryRun ? ["--dry-run"] : []}`;
		published++;
	}
} finally {
	fs.rmSync(tarballs, { recursive: true, force: true });
}
console.log(`${published} published, ${packages.length - published} already there`);
