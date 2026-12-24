import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
	applyTheme,
	checkTheme,
	presets,
	readPreset,
	themeProblems,
	writeTheme,
} from "../src/theme.js";

const all = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-theme-"));
afterAll(() => fs.rmSync(all, { recursive: true }));

const OLD = `@tailwind base;
@tailwind components;
@tailwind utilities;

:root,
.light {
	--background: #ffffff;
}

.dark {
	--background: #0a0a0a;
}

.title {
	font-size: 20px;
}
`;

test("every preset has all that the components use", () => {
	expect(presets()).toContain("zinc");
	for (const name of presets()) expect(themeProblems(readPreset(name))).toEqual([]);
});

test("a theme with a missing color, a color Lynx cannot read, or a lopsided scheme is refused", () => {
	const theme = readPreset("zinc");
	delete theme.dark.muted;
	theme.light.primary = "oklch(0.2 0 0)";
	theme.light.extra = "#fff";
	const problems = themeProblems(theme).join("\n");
	expect(problems).toContain('dark has no "muted"');
	expect(problems).toContain("Use #rrggbb or rgba");
	expect(problems).toContain('dark has no "extra", and light has');
});

test("an old app.css gets the theme in place of its variables, and keeps the rest", () => {
	const css = applyTheme(OLD, readPreset("zinc"));
	expect(css.match(/sveltynx:theme start/g)?.length).toBe(1);
	expect(css.match(/\.dark \{/g)?.length).toBe(1);
	expect(css).not.toContain("#0a0a0a");
	expect(css).toContain("--radius-lg: 12px;");
	expect(css).toContain(".title {\n\tfont-size: 20px;\n}");
	expect(css.indexOf("@tailwind utilities;")).toBeLessThan(css.indexOf("sveltynx:theme start"));
	// Doing it again changes nothing.
	expect(applyTheme(css, readPreset("zinc"))).toBe(css);
});

test("a preset is written to the app, and the app then passes the check", () => {
	fs.mkdirSync(path.join(all, "src"), { recursive: true });
	fs.writeFileSync(path.join(all, "src/app.css"), OLD);
	expect(checkTheme(all)[0]).toContain("no src/theme.json");
	expect(writeTheme(all, readPreset("orange"))).toEqual([
		"src/theme.json",
		"src/app.css",
		"tailwind.config.js",
	]);
	expect(checkTheme(all)).toEqual([]);
	fs.appendFileSync(path.join(all, "src/theme.json"), "");
	const theme = JSON.parse(fs.readFileSync(path.join(all, "src/theme.json"), "utf8"));
	theme.light.primary = "#000000";
	fs.writeFileSync(path.join(all, "src/theme.json"), JSON.stringify(theme));
	expect(checkTheme(all).join()).toContain("src/app.css is not what src/theme.json makes");
});

test("an app without Tailwind gets the colors, and no config of Tailwind", () => {
	const root = path.join(all, "plain");
	fs.mkdirSync(root);
	fs.writeFileSync(path.join(root, "package.json"), '{"devDependencies":{"svelte":"1"}}');
	expect(writeTheme(root, readPreset("zinc"))).toEqual(["src/theme.json", "src/app.css"]);
	expect(fs.readFileSync(path.join(root, "src/app.css"), "utf8")).not.toContain("@tailwind");
	expect(fs.existsSync(path.join(root, "tailwind.config.js"))).toBe(false);
	expect(checkTheme(root)).toEqual([]);
});
