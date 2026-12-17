import fs from "node:fs";
import path from "node:path";
import { checkTheme, presets, readPreset, type Theme, writeTheme } from "./theme.js";

/** `sveltynx theme`: pick a preset, apply `src/theme.json` again, or check it. */
export function runTheme(root: string, preset: string | undefined, check: boolean): void {
	if (check) {
		const problems = checkTheme(root);
		if (problems.length) {
			console.error(`The theme has problems:\n\n  ${problems.join("\n  ")}\n`);
			process.exitCode = 1;
			return;
		}
		console.log("The theme is fine.");
		return;
	}
	const file = path.join(root, "src/theme.json");
	if (!preset && !fs.existsSync(file)) {
		console.log(
			`Themes:\n\n  ${presets().join("\n  ")}\n\nUse one with: sveltynx theme ${presets()[0]}`,
		);
		return;
	}
	const theme = preset ? readPreset(preset) : (JSON.parse(fs.readFileSync(file, "utf8")) as Theme);
	for (const written of writeTheme(root, theme)) console.log(`wrote   ${written}`);
	const problems = checkTheme(root);
	if (problems.length) console.warn(`\n  ${problems.join("\n  ")}`);
}
