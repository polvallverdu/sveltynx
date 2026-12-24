import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MANAGERS, PIECES } from "./pieces.js";

const SOURCE = fileURLToPath(new URL("./dist", import.meta.url));

/** The app's folder name as a word that ids and links can have. */
export function wordOf(folder) {
	const word = path
		.basename(folder)
		.toLowerCase()
		.replace(/[^a-z\d]/g, "");
	return /^[a-z]/.test(word) ? word : `app${word}`;
}

export const nameOf = (folder) =>
	path
		.basename(folder)
		.split(/[-_.\s]+/)
		.filter(Boolean)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join(" ");

export const idOf = (folder) => `com.example.${wordOf(folder)}`;
export const isId = (id) => /^[a-z]\w*(\.[a-z]\w*)+$/i.test(id);
export const isFree = (target) =>
	!fs.existsSync(target) || fs.readdirSync(target).every((name) => name === ".git");

/** Whether `rule`, such as `map`, `!sign-in` or `map | pwa`, is true for what was chosen. */
const holds = (rule, chosen) =>
	rule
		.split("|")
		.map((name) => name.trim())
		.some((name) => (name[0] === "!" ? !chosen.has(name.slice(1)) : chosen.has(name)));

// A comment that starts with "?" says who gets a line, or the lines up to the one with "}".
const MARK = /[ \t]*(?:\/\/|#|\/\*|<!--)\? ([^{}\n]*?)(?: (\{))?(?: ?(?:\*\/|-->))?$/;
const END = /^\s*(?:\/\/|\/\*|<!--)\? \}/;

/** The lines of a file that this app gets. */
export function pick(text, chosen) {
	const lines = [];
	let isIn = true;
	for (const line of text.split("\n")) {
		if (END.test(line)) {
			isIn = true;
			continue;
		}
		const [mark, rule, opens] = MARK.exec(line) ?? [];
		if (opens) isIn = holds(rule, chosen);
		else if (isIn && (mark === undefined || holds(rule, chosen)))
			lines.push(mark === undefined ? line : line.slice(0, -mark.length));
	}
	return lines.join("\n");
}

const TEXT = /\.(?:c?js|ts|svelte|css|html|md|json|yml)$|gitignore$/;

/** `text` as it has to be written in a file of this kind. */
function quote(file, text) {
	if (/\.(?:js|ts)$/.test(file)) return JSON.stringify(text).slice(1, -1);
	if (/\.(?:svelte|html)$/.test(file))
		return text.replace(/[&<>"{}]/g, (character) => `&#${character.charCodeAt(0)};`);
	return text;
}

/** Everything in `folder`, with its path from there. */
const filesIn = (folder) =>
	fs
		.readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));

const sorted = (object) =>
	Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : 1)));

/**
 * Writes an app into `target`. It is `template`, and over it, from the folder in `pieces` of each
 * thing that was chosen, `all` and the folders named after another thing that was chosen.
 */
export function makeApp(target, { name, id, template, pieces, manager }) {
	const style = pieces.includes("tailwind") ? "tailwind" : "css";
	const layers = [style, template, ...Object.keys(PIECES).filter((piece) => piece !== "tailwind")];
	const chosen = new Set([style, template, manager, ...pieces]);

	const folders = [path.join(SOURCE, "template")];
	const manifests = [];
	for (const layer of layers.filter((layer) => chosen.has(layer))) {
		const root = path.join(SOURCE, "pieces", layer);
		for (const entry of fs.readdirSync(root).sort()) {
			if (entry === "package.json") manifests.push(path.join(root, entry));
			else if (entry === "all" || entry.split(",").some((one) => chosen.has(one)))
				folders.push(path.join(root, entry));
		}
	}

	const { exec, add, clean } = MANAGERS[manager];
	const texts = {
		__NAME__: name,
		__ID__: id,
		__SCHEME__: wordOf(target),
		__CLEAN_INSTALL__: clean,
	};
	for (const folder of folders) {
		for (const file of filesIn(folder)) {
			// npm leaves files called `.gitignore` out of packages.
			const to = path.join(target, file.replace(/(^|[\\/])gitignore$/, "$1.gitignore"));
			fs.mkdirSync(path.dirname(to), { recursive: true });
			fs.copyFileSync(path.join(folder, file), to);
			if (!TEXT.test(file)) continue;
			const before = fs.readFileSync(to, "utf8");
			let text = pick(before, chosen);
			if (/\.(?:md|yml)$/.test(file)) {
				text = text
					.replaceAll("bunx", exec)
					.replaceAll("bun add", add)
					.replace(/\bbun (run|install)\b/g, `${manager} $1`);
			}
			text = text.replace(/__[A-Z_]+__/g, (key) => (key in texts ? quote(file, texts[key]) : key));
			if (text !== before) fs.writeFileSync(to, text);
		}
	}

	const file = path.join(target, "package.json");
	const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
	manifest.name =
		path
			.basename(target)
			.toLowerCase()
			.replace(/[^a-z\d._-]+/g, "-")
			.replace(/^[._-]+/, "") || "app";
	for (const part of manifests) {
		const { scripts, devDependencies } = JSON.parse(fs.readFileSync(part, "utf8"));
		Object.assign(manifest.scripts, scripts);
		Object.assign(manifest.devDependencies, devDependencies);
	}
	manifest.devDependencies = sorted(manifest.devDependencies);
	fs.writeFileSync(file, `${JSON.stringify(manifest, null, "\t")}\n`);
}
