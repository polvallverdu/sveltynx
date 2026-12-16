// Makes a new app from the packages' tarballs, as a user would from npm. The workspace hides
// missing files, missing dependencies and `workspace:` versions. This does not.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { createApp } from "./packed.js";

test("a new app outside the repo builds from the packed packages", () => {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-"));
	try {
		const { app, run } = createApp(folder);
		run(app, "bun", "install");
		run(app, "bun", "run", "check");
		run(app, "bun", "run", "build");
		const bundle = path.join(app, ".sveltynx/bundle/main.lynx.bundle");
		assert.ok(fs.statSync(bundle).size > 10_000);
		assert.ok(fs.existsSync(path.join(app, "build/index.js")));
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
});
