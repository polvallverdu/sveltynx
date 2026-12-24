// Makes new apps from the packages' tarballs, as a user would from npm. The workspace hides missing
// files, missing dependencies and `workspace:` versions. This does not.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { packed, run } from "./packed.js";

const PIECES = ["sign-in", "sqlite", "map", "notifications", "pwa", "github"];
const everything = PIECES.map((piece) => `--${piece}`);

let folder;
let create;
before(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-"));
	create = packed(folder);
});
after(() => fs.rmSync(folder, { recursive: true, force: true }));

/** Makes an app, checks it and builds it. What `svelte-check` only warns about is wrong here too. */
function works(name, ...options) {
	const app = create(name, ...options);
	const said = run(app, "bun", "run", "check");
	assert.match(said, /0 ERRORS 0 WARNINGS|found 0 errors and 0 warnings/, said);
	run(app, "bun", "run", "build");
	const bundle = path.join(app, ".sveltynx/bundle/main.lynx.bundle");
	assert.ok(fs.statSync(bundle).size > 10_000);
	assert.ok(fs.existsSync(path.join(app, "build/index.js")));
	return app;
}
/** Each app is a few hundred megabytes. */
const remove = (app) => fs.rmSync(app, { recursive: true, force: true });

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

test("everything at once builds, in each template and style", () => {
	remove(works("all", ...everything));
	remove(works("all-plain", "--no-tailwind", ...everything));
	remove(works("all-minimal", "--template", "minimal", ...everything));
	remove(works("all-minimal-plain", "--template", "minimal", "--no-tailwind", ...everything));
});

for (const piece of PIECES) {
	test(`${piece} alone builds`, () => remove(works(piece, `--${piece}`)));
}
