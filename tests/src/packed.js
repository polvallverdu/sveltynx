import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

/** Packs every package, and makes `app` in `folder` with the packed `create-sveltynx`. */
export function createApp(folder) {
	const run = (cwd, ...command) =>
		execFileSync(command[0], command.slice(1), { cwd, encoding: "utf8", stdio: "pipe" });
	const tarballs = {};
	for (const name of fs.readdirSync(path.join(root, "packages"))) {
		const file = path.join(folder, `${name}.tgz`);
		run(path.join(root, "packages", name), "bun", "pm", "pack", "--quiet", "--filename", file);
		const manifest = run(folder, "tar", "xzOf", file, "package/package.json");
		assert.doesNotMatch(manifest, /"(workspace|catalog):/);
		tarballs[JSON.parse(manifest).name] = `file:${file}`;
	}
	fs.mkdirSync(path.join(folder, "create"));
	run(folder, "tar", "xzf", path.join(folder, "create.tgz"), "-C", "create");
	run(folder, "node", "create/package/index.js", "app");

	// Their versions are not on npm yet, also where they depend on each other.
	const app = path.join(folder, "app");
	const file = path.join(app, "package.json");
	const manifest = JSON.parse(fs.readFileSync(file));
	delete tarballs["create-sveltynx"];
	for (const name of Object.keys(manifest.devDependencies)) {
		manifest.devDependencies[name] = tarballs[name] ?? manifest.devDependencies[name];
	}
	manifest.overrides = tarballs;
	fs.writeFileSync(file, JSON.stringify(manifest));
	return { app, run };
}
