// A new app with every piece, from the packed packages.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { PIECES, remove, worksIn } from "./packed.js";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-"));
let works;
before(() => {
	works = worksIn(folder);
});
after(() => remove(folder));

const everything = PIECES.map((piece) => `--${piece}`);

for (const [name, ...options] of [
	["all"],
	["all-plain", "--no-tailwind"],
	["all-minimal", "--template", "minimal"],
	["all-minimal-plain", "--template", "minimal", "--no-tailwind"],
]) {
	test(`everything at once builds: ${name}`, () => remove(works(name, ...options, ...everything)));
}
