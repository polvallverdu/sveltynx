import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
/** The modules that a new app can have. */
const MODULES = ["sqlite", "maps", "notifications"];

/** Runs a command, and says what it wrote if it fails. */
export function run(cwd, ...command) {
	try {
		return execFileSync(command[0], command.slice(1), { cwd, encoding: "utf8", stdio: "pipe" });
	} catch (error) {
		throw new Error(`${command.join(" ")} failed\n${error.stdout}\n${error.stderr}`);
	}
}

/** Packs the packages into `folder`, as npm would have them. The answer has their files by name. */
function pack(folder, modules) {
	const tarballs = {};
	const sources = [
		...fs.readdirSync(path.join(root, "packages")).map((name) => ["packages", name]),
		...modules.map((name) => ["modules", name]),
	];
	for (const [kind, name] of sources) {
		const file = path.join(folder, `${name}.tgz`);
		run(path.join(root, kind, name), "bun", "pm", "pack", "--quiet", "--filename", file);
		const manifest = run(folder, "tar", "xzOf", file, "package/package.json");
		assert.doesNotMatch(manifest, /"(workspace|catalog):/);
		tarballs[JSON.parse(manifest).name] = `file:${file}`;
	}
	return tarballs;
}

/** Installs the app in the folder `app` with the packed packages. */
function install(app, tarballs) {
	// Their versions are not on npm yet, also where they depend on each other.
	const file = path.join(app, "package.json");
	const manifest = JSON.parse(fs.readFileSync(file));
	const { catalog } = JSON.parse(fs.readFileSync(path.join(root, "package.json"))).workspaces;
	for (const [name, range] of Object.entries(manifest.devDependencies)) {
		const version = range === "catalog:" ? catalog[name] : range;
		manifest.devDependencies[name] = tarballs[name] ?? version;
	}
	manifest.overrides = tarballs;
	fs.writeFileSync(file, JSON.stringify(manifest));
	run(app, "bun", "install");
}

/** Copies an example of this repository into `folder`, and installs it as somebody who uses npm. */
export function packedExample(folder, name) {
	const modules = fs.readdirSync(path.join(root, "modules"));
	const tarballs = pack(folder, modules);
	const app = path.join(folder, name);
	const files = run(
		path.join(root, "examples", name),
		"git",
		"ls-files",
		"-co",
		"--exclude-standard",
	);
	for (const file of files.trim().split("\n")) {
		fs.mkdirSync(path.dirname(path.join(app, file)), { recursive: true });
		fs.copyFileSync(path.join(root, "examples", name, file), path.join(app, file));
	}
	install(app, tarballs);
	return app;
}

/**
 * Packs every package into `folder`. The answer makes an app called `name` there with the packed
 * `create-sveltynx` and `options`, and installs it.
 */
export function packed(folder) {
	const tarballs = pack(folder, MODULES);
	fs.mkdirSync(path.join(folder, "create"));
	run(folder, "tar", "xzf", path.join(folder, "create.tgz"), "-C", "create");
	delete tarballs["create-sveltynx"];

	return (name, ...options) => {
		run(folder, "node", "create/package/index.js", name, ...options);
		const app = path.join(folder, name);
		install(app, tarballs);
		return app;
	};
}
