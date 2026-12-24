import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkTheme, isWithoutTailwind } from "./theme.js";

const SOURCE = fileURLToPath(new URL("../components", import.meta.url));

/** What was copied once and is in the package now, so that an app has no copy to keep up to date. */
const IN_PACKAGE = [
	"Button",
	"Checkbox",
	"Header",
	"Progress",
	"Segments",
	"Select",
	"Spinner",
	"Switch",
	"Tabs",
];

/** The components a file imports from its own folder. */
const uses = (file: string) =>
	[...fs.readFileSync(file, "utf8").matchAll(/from ["']\.\/([\w.-]+)["']/g)].map(
		([, name]) => name as string,
	);

/** The packages with native code that a file imports. A new app does not have them. */
const modules = (file: string) =>
	[...fs.readFileSync(file, "utf8").matchAll(/from ["'](@sveltynx\/(?!kit\b)[\w-]+)["']/g)].map(
		([, name]) => name as string,
	);

/** Says what to install, if the app does not have it yet. */
function sayMissing(root: string, files: Iterable<string>): void {
	const manifest = path.join(root, "package.json");
	const { dependencies, devDependencies } = fs.existsSync(manifest)
		? JSON.parse(fs.readFileSync(manifest, "utf8"))
		: {};
	const needed = new Set([...files].flatMap((file) => modules(path.join(SOURCE, file))));
	const missing = [...needed].filter((name) => !{ ...dependencies, ...devDependencies }[name]);
	if (!missing.length) return;
	console.log(
		`\nThey need native code that the app does not have yet. Install it, and build the app again:\n\n  bun add ${missing.join(" ")}\n  bun run android   or   bun run ios`,
	);
}

/** Copies components into the app, with those they are made of. From then on they are the app's. */
export function addComponents(root: string, names: string[], force: boolean): void {
	const all = fs
		.readdirSync(SOURCE)
		.filter((file) => file.endsWith(".svelte"))
		.map((file) => file.slice(0, -".svelte".length));
	if (!names.length) {
		console.log(
			`Components to copy:\n\n  ${all.join("\n  ")}\n\nCopy some with: sveltynx add ${all[0]}\n\nNothing to copy for these, which are the phone's own controls:\n\n  import { ${IN_PACKAGE.join(", ")} } from "@sveltynx/kit/components";`,
		);
		return;
	}
	const wanted = new Set<string>();
	const want = (file: string) => {
		if (wanted.has(file)) return;
		wanted.add(file);
		for (const other of uses(path.join(SOURCE, file))) want(other);
	};
	const packaged = IN_PACKAGE.filter((known) =>
		names.some((name) => name.toLowerCase() === known.toLowerCase()),
	);
	if (packaged.length) {
		console.log(
			`Nothing to copy for ${packaged.join(" and ")}. Write this in a page:\n\n  import { ${packaged.join(", ")} } from "@sveltynx/kit/components";\n`,
		);
	}
	const copied = names.filter(
		(name) => !packaged.some((one) => one.toLowerCase() === name.toLowerCase()),
	);
	if (!copied.length) return;
	for (const name of copied[0] === "all" ? all : copied) {
		const found = all.find((known) => known.toLowerCase() === name.toLowerCase());
		if (!found) throw new Error(`There is no component "${name}". There are: ${all.join(", ")}`);
		want(`${found}.svelte`);
	}
	const target = path.join(root, "src/lib/components/ui");
	fs.mkdirSync(target, { recursive: true });
	for (const file of wanted) {
		const to = path.join(target, file);
		if (fs.existsSync(to) && !force) {
			console.log(`kept    ${path.relative(root, to)}`);
			continue;
		}
		fs.copyFileSync(path.join(SOURCE, file), to);
		console.log(`copied  ${path.relative(root, to)}`);
	}
	sayMissing(root, wanted);
	if (isWithoutTailwind(root)) {
		console.log(
			"\nThey get their look from Tailwind classes, and the app does not have Tailwind. Add it, or give them a <style>",
		);
	}
	const problems = checkTheme(root);
	if (problems.length) {
		console.log(
			`\nThe components use colors and radii that the theme must have. Fix it with: sveltynx theme zinc\n  ${problems.join("\n  ")}`,
		);
	}
}
