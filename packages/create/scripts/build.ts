/** Puts the template together: its own files, the components it starts with, and the versions. */
import fs from "node:fs";
import path from "node:path";

const here = path.resolve(import.meta.dir, "..");
const root = path.resolve(here, "../..");
const target = path.join(here, "dist/template");
const COMPONENTS = ["Button", "Card", "Header", "Segments", "Tabs"];

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const { catalog } = read("package.json").workspaces as { catalog: Record<string, string> };

fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(path.join(here, "template"), target, {
	recursive: true,
	filter: (file) => !/[\\/](?:build|\.gradle|\.kotlin|node_modules|xcuserdata)$/.test(file),
});
const components = path.join(target, "src/lib/components/ui");
fs.mkdirSync(components, { recursive: true });
for (const name of COMPONENTS) {
	fs.copyFileSync(
		path.join(root, `packages/cli/components/${name}.svelte`),
		path.join(components, `${name}.svelte`),
	);
}
const manifest = JSON.parse(fs.readFileSync(path.join(target, "package.json"), "utf8"));
const folders = { sveltynx: "core", "@sveltynx/kit": "kit", "@sveltynx/cli": "cli" };
for (const [name, range] of Object.entries(manifest.devDependencies)) {
	if (range === "catalog:") manifest.devDependencies[name] = catalog[name];
	if (range === "workspace:") {
		const folder = folders[name as keyof typeof folders];
		manifest.devDependencies[name] = `^${read(`packages/${folder}/package.json`).version}`;
	}
}
fs.writeFileSync(path.join(target, "package.json"), `${JSON.stringify(manifest, null, "\t")}\n`);
