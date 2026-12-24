// Makes new apps from the packages' tarballs, as a user would from npm. The workspace hides missing
// files, missing dependencies and `workspace:` versions. This does not. The pieces that a new app can
// have are in packed-pieces.test.js and packed-everything.test.js, so that CI can spread them.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { remove, worksIn } from "./packed.js";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-"));
let works;
before(() => {
	works = worksIn(folder);
});
after(() => remove(folder));

test("a new app outside the repo builds from the packed packages", () => {
	const app = works("app");
	// What an AI agent is told, and the docs it is told about.
	const agents = fs.readFileSync(path.join(app, "AGENTS.md"), "utf8");
	assert.match(agents, /^# App\n/);
	assert.equal(fs.readFileSync(path.join(app, "CLAUDE.md"), "utf8"), "@AGENTS.md\n");
	const [, index] = agents.match(/`(node_modules\/\S+\.md)`/);
	assert.match(fs.readFileSync(path.join(app, index), "utf8"), /guides\/styling\.md/);
	assert.ok(fs.existsSync(path.join(app, path.dirname(index), "guides/styling.md")));
	remove(app);
});

test("a minimal app builds, with Tailwind and without", () => {
	remove(works("minimal", "--template", "minimal"));
	remove(works("plain", "--template", "minimal", "--no-tailwind"));
});
