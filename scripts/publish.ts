/**
 * Publishes every package whose version is not on the registry yet. `changeset publish` can't: it
 * calls npm, which leaves `workspace:` and `catalog:` in the dependencies, so nothing would install.
 * `bun publish` writes the real versions.
 *
 * `--registry <url>` (or `NPM_CONFIG_REGISTRY`) publishes somewhere other than npm, such as a local
 * Verdaccio for a rehearsal. `--dry-run` packs each package and publishes nothing.
 */

import { parseArgs } from "node:util";
import { $, Glob } from "bun";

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

interface Manifest {
	name: string;
	version: string;
	private?: boolean;
}
const packages: { folder: string; manifest: Manifest }[] = [];
for await (const file of new Glob("{packages,modules}/*/package.json").scan()) {
	const manifest: Manifest = await Bun.file(file).json();
	if (!manifest.private) packages.push({ folder: file.replace("/package.json", ""), manifest });
}
// `sveltynx` goes first, since the others depend on it.
packages.sort((a, b) => a.manifest.name.length - b.manifest.name.length);

console.log(`Publishing to ${registry}${dryRun ? " (dry run)" : ""}`);
let published = 0;
for (const { folder, manifest } of packages) {
	const id = `${manifest.name}@${manifest.version}`;
	const response = await fetch(
		`${registry}/${manifest.name.replace("/", "%2F")}/${manifest.version}`,
	);
	if (response.ok) {
		console.log(`${id} is already published`);
		continue;
	}
	if (response.status !== 404) throw new Error(`${registry} answered ${response.status} for ${id}`);
	await $`bun publish --access public --registry ${registry} ${dryRun ? ["--dry-run"] : []}`.cwd(
		folder,
	);
	published++;
}
console.log(`${published} published, ${packages.length - published} already there`);
