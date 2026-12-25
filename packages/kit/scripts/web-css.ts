/**
 * Writes `dist/web/controls.css` from `src/controls.css`, with less weight for each rule than any
 * class has. The order of a website's stylesheets is up to the bundler, so weight has to decide. Two
 * element names are more than the one that `@lynx-js/web-elements` gives its rules.
 *
 * After it comes `src/web-controls.css`, with what only a website has: a mouse, a keyboard, and what
 * bits-ui opens.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const read = (name: string) => fs.readFileSync(path.join(root, "src", name), "utf8");
const css = read("controls.css");
fs.writeFileSync(
	path.join(root, "dist/web/controls.css"),
	css
		.replace(/^(\.[\w-]+(?::[\w-]+)?) \{$/gm, "html body :where($1) {")
		// On the phone a tap gives a button no focus. A browser does, and shows it only for a keyboard.
		.replaceAll(":focus)", ":focus-visible)") + read("web-controls.css"),
);
