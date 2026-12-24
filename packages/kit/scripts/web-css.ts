/**
 * Writes `dist/web/controls.css` from `src/controls.css`, with less weight for each rule than any
 * class has. The order of a website's stylesheets is up to the bundler, so weight has to decide. Two
 * element names are more than the one that `@lynx-js/web-elements` gives its rules.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const css = fs.readFileSync(path.join(root, "src/controls.css"), "utf8");
fs.writeFileSync(
	path.join(root, "dist/web/controls.css"),
	css
		.replace(/^(\.[\w-]+(?::[\w-]+)?) \{$/gm, "html body :where($1) {")
		// On the phone a tap gives a button no focus. A browser does, and shows it only for a keyboard.
		.replaceAll(":focus)", ":focus-visible)"),
);
