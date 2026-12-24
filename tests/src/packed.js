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

/**
 * Packs every package into `folder`, as npm would have them. The answer makes an app called `name`
 * there with the packed `create-sveltynx` and `options`, and installs it.
 */
export function packed(folder) {
	const tarballs = {};
	const sources = [
		...fs.readdirSync(path.join(root, "packages")).map((name) => ["packages", name]),
		...MODULES.map((name) => ["modules", name]),
	];
	for (const [kind, name] of sources) {
		const file = path.join(folder, `${name}.tgz`);
		run(path.join(root, kind, name), "bun", "pm", "pack", "--quiet", "--filename", file);
		const manifest = run(folder, "tar", "xzOf", file, "package/package.json");
		assert.doesNotMatch(manifest, /"(workspace|catalog):/);
		tarballs[JSON.parse(manifest).name] = `file:${file}`;
	}
	fs.mkdirSync(path.join(folder, "create"));
	run(folder, "tar", "xzf", path.join(folder, "create.tgz"), "-C", "create");
	delete tarballs["create-sveltynx"];

	return (name, ...options) => {
		run(folder, "node", "create/package/index.js", name, ...options);
		// Their versions are not on npm yet, also where they depend on each other.
		const app = path.join(folder, name);
		const file = path.join(app, "package.json");
		const manifest = JSON.parse(fs.readFileSync(file));
		for (const name of Object.keys(manifest.devDependencies)) {
			manifest.devDependencies[name] = tarballs[name] ?? manifest.devDependencies[name];
		}
		manifest.overrides = tarballs;
		fs.writeFileSync(file, JSON.stringify(manifest));
		run(app, "bun", "install");
		return app;
	};
}
