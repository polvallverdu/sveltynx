/**
 * Publishes every package whose version is not on npm yet. `changeset publish` can't: it calls
 * npm, which leaves `workspace:` and `catalog:` in the dependencies, so nothing would install.
 * `bun publish` writes the real versions.
 */
import { $, Glob } from "bun";

const dryRun = process.argv.includes("--dry-run");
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

for (const { folder, manifest } of packages) {
	const id = `${manifest.name}@${manifest.version}`;
	const response = await fetch(`https://registry.npmjs.org/${manifest.name}/${manifest.version}`);
	if (response.ok) {
		console.log(`${id} is already published`);
		continue;
	}
	if (response.status !== 404) throw new Error(`npm answered ${response.status} for ${id}`);
	await $`bun publish --access public ${dryRun ? ["--dry-run"] : []}`.cwd(folder);
}
