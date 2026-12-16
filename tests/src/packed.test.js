// Installs the packages from their tarballs, as a user would. The workspace hides missing files,
// missing dependencies and `workspace:` versions; this does not.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));

test("a project outside the repo builds from the packed packages", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-"));
	const run = (cwd, ...command) =>
		execFileSync(command[0], command.slice(1), { cwd, encoding: "utf8", stdio: "pipe" });
	try {
		const tarballs = {};
		for (const name of ["core", "build", "kit"]) {
			const source = path.join(root, "packages", name);
			const file = path.join(folder, `${name}.tgz`);
			run(source, "bun", "pm", "pack", "--quiet", "--filename", file);
			const manifest = run(folder, "tar", "xzOf", file, "package/package.json");
			assert.doesNotMatch(manifest, /"(workspace|catalog):/);
			tarballs[JSON.parse(manifest).name] = `file:${file}`;
		}
		const app = path.join(folder, "app");
		const example = path.join(root, "examples/hello");
		fs.cpSync(example, app, {
			recursive: true,
			filter: (file) => !/node_modules|\.svelte-kit|dist$/.test(path.relative(example, file)),
		});
		const { catalog } = JSON.parse(fs.readFileSync(path.join(root, "package.json"))).workspaces;
		const manifest = JSON.parse(fs.readFileSync(path.join(app, "package.json")));
		for (const name of Object.keys(manifest.devDependencies)) {
			manifest.devDependencies[name] = tarballs[name] ?? catalog[name];
		}
		// The packages depend on each other by version, and that version is not on npm yet.
		manifest.overrides = tarballs;
		fs.writeFileSync(path.join(app, "package.json"), JSON.stringify(manifest));
		run(app, "bun", "install");
		run(app, "bun", "run", "build");
		for (const bundle of ["main.lynx.bundle", "main.web.bundle"]) {
			assert.ok(fs.statSync(path.join(app, "dist", bundle)).size > 10_000);
		}
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
});
