// A new app with one piece, for each of them, from the packed packages.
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

for (const piece of PIECES) {
	test(`${piece} alone builds`, () => remove(works(piece, `--${piece}`)));
}
