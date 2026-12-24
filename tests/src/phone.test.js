// Runs the phone's script of apps that are installed as from npm, up to where the engine asks for the
// first page. The build treats packages in `node_modules` differently from those of this repository: it
// keeps their `const`, so one that a module reads too early stops the app, and only there.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { packedExample, run } from "./packed.js";

const engine = fileURLToPath(new URL("engine.cjs", import.meta.url));

for (const name of ["trails", "native"]) {
	test(`${name} starts on the phone with the packed packages`, () => {
		const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-phone-"));
		try {
			const app = packedExample(folder, name);
			// Rspeedy then also writes the scripts that are in the bundle.
			run(app, "env", "DEBUG=rspeedy", "bun", "run", "build");
			const script = path.join(app, ".sveltynx/bundle/.rspeedy/main/main-thread.js");
			assert.equal(execFileSync("node", [engine, script], { encoding: "utf8" }), "function\n");
		} finally {
			fs.rmSync(folder, { recursive: true, force: true });
		}
	});
}
