/** Puts the files of a new app together: the components it starts with, the rules for AI agents, and the versions. */
import fs from "node:fs";
import path from "node:path";

const here = path.resolve(import.meta.dir, "..");
const root = path.resolve(here, "../..");
const target = path.join(here, "dist");
/** Components of `sveltynx add` that a piece starts with, and the folder of the piece. */
const COMPONENTS = { Card: "tabs/tailwind", Input: "tailwind/sign-in,sqlite" };

const read = (file: string) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const { catalog } = read("package.json").workspaces as { catalog: Record<string, string> };

fs.rmSync(target, { recursive: true, force: true });
for (const folder of ["template", "pieces"]) {
	fs.cpSync(path.join(here, folder), path.join(target, folder), {
		recursive: true,
		filter: (file) => !/[\\/](?:build|\.gradle|\.kotlin|node_modules|xcuserdata)$/.test(file),
	});
}
for (const [name, piece] of Object.entries(COMPONENTS)) {
	const components = path.join(target, "pieces", piece, "src/lib/components/ui");
	fs.mkdirSync(components, { recursive: true });
	fs.copyFileSync(
		path.join(root, `packages/cli/components/${name}.svelte`),
		path.join(components, `${name}.svelte`),
	);
}
// The rules for AI agents are those of the skill, from its first section on.
const skill = fs.readFileSync(path.join(root, "skills/sveltynx/SKILL.md"), "utf8");
const agents = path.join(target, "template/AGENTS.md");
const rules = skill.slice(skill.indexOf("\n## ") + 1).trimEnd();
fs.writeFileSync(
	agents,
	fs.readFileSync(agents, "utf8").replace("__RULES__", () => rules),
);

/** The version of each package of this repository, by its name. */
const versions = new Map(
	["packages", "modules"].flatMap((folder) =>
		fs
			.readdirSync(path.join(root, folder))
			.filter((name) => fs.existsSync(path.join(root, folder, name, "package.json")))
			.map((name) => read(`${folder}/${name}/package.json`))
			.map(({ name, version }) => [name as string, version as string] as const),
	),
);
const manifests = [
	path.join(target, "template"),
	...fs.readdirSync(path.join(target, "pieces")).map((name) => path.join(target, "pieces", name)),
]
	.map((folder) => path.join(folder, "package.json"))
	.filter((file) => fs.existsSync(file));
for (const file of manifests) {
	const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
	for (const [name, range] of Object.entries(manifest.devDependencies ?? {})) {
		const found = range === "catalog:" ? catalog[name] : `^${versions.get(name)}`;
		if (range !== "catalog:" && range !== "workspace:") continue;
		if (!found || found === "^undefined") throw new Error(`${name} has no version`);
		manifest.devDependencies[name] = found;
	}
	fs.writeFileSync(file, `${JSON.stringify(manifest, null, "\t")}\n`);
}
