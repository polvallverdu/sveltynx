#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HELP = `bun create sveltynx <folder>

  --name <name>   What the app is called. The folder's name, unless you say otherwise
  --id <id>       Its id in the stores, such as com.example.app
`;

const { values, positionals } = parseArgs({
	allowPositionals: true,
	options: {
		name: { type: "string" },
		id: { type: "string" },
		help: { type: "boolean", short: "h" },
	},
});

function fail(message) {
	console.error(`\n${message}\n`);
	process.exit(1);
}

const [folder] = positionals;
if (values.help || !folder) {
	console.log(HELP);
	process.exit(folder || values.help ? 0 : 1);
}

const target = path.resolve(folder);
if (fs.existsSync(target) && fs.readdirSync(target).some((name) => name !== ".git")) {
	fail(`${target} has files in it already`);
}

const slug = path.basename(target);
const name =
	values.name ??
	slug
		.split(/[-_.\s]+/)
		.filter(Boolean)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(" ");
const word = slug.toLowerCase().replace(/[^a-z\d]/g, "");
const id = values.id ?? `com.example.${/^[a-z]/.test(word) ? word : `app${word}`}`;
if (!/^[a-z]\w*(\.[a-z]\w*)+$/i.test(id)) {
	fail(`"${id}" is not an app id. Use one like com.example.app`);
}

fs.cpSync(fileURLToPath(new URL("./dist/template", import.meta.url)), target, { recursive: true });
// npm leaves files called `.gitignore` out of packages.
for (const place of [".", "android", "ios"]) {
	fs.renameSync(path.join(target, place, "gitignore"), path.join(target, place, ".gitignore"));
}
const edit = (file, change) => {
	const full = path.join(target, file);
	fs.writeFileSync(full, change(fs.readFileSync(full, "utf8")));
};
const scheme = `${/^[a-z]/.test(word) ? word : `app${word}`}`;
const texts = { __NAME__: name, __ID__: id, __SCHEME__: scheme };
for (const file of ["sveltynx.config.js", "README.md", "AGENTS.md", "src/routes/+layout.svelte"]) {
	edit(file, (text) => {
		const quote = file.endsWith(".js") ? (value) => JSON.stringify(value).slice(1, -1) : String;
		return text.replace(/__[A-Z]+__/g, (key) => (key in texts ? quote(texts[key]) : key));
	});
}
edit("package.json", (text) => {
	const manifest = JSON.parse(text);
	manifest.name = slug.toLowerCase().replace(/[^a-z\d._-]+/g, "-");
	return `${JSON.stringify(manifest, null, "\t")}\n`;
});

const manager =
	/^(bun|pnpm|yarn|npm)\//.exec(process.env.npm_config_user_agent ?? "")?.[1] ?? "bun";
console.log(`
${name} is ready. Next:

  cd ${path.relative(process.cwd(), target) || "."}
  ${manager} install
  ${manager} run dev        the website, and the phone's bundle
  ${manager} run android    builds the app and opens it on your phone or emulator
  ${manager} run ios        builds the app and opens it in the iOS Simulator (a Mac, with Xcode)
`);
