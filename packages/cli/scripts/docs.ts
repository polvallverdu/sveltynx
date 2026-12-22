/** Puts the docs into the package as markdown, so an AI agent in an app reads those of its version. */
import fs from "node:fs";
import path from "node:path";
import { packageFiles } from "../../../website/src/markdown/docs.js";

const here = path.resolve(import.meta.dir, "..");
const { version } = JSON.parse(fs.readFileSync(path.join(here, "package.json"), "utf8"));
const target = path.join(here, "docs");

fs.rmSync(target, { recursive: true, force: true });
for (const [file, text] of packageFiles(path.resolve(here, "../../website"), version)) {
	const full = path.join(target, file);
	fs.mkdirSync(path.dirname(full), { recursive: true });
	fs.writeFileSync(full, text);
}
