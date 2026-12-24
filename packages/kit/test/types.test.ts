import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";

const here = path.join(import.meta.dir, "types");

test("svelte-check finds a wrong prop, a wrong value and a wrong event, and nothing in what is right", () => {
	const { stdout } = spawnSync(
		path.resolve(import.meta.dir, "../node_modules/.bin/svelte-check"),
		["--workspace", here, "--tsconfig", "tsconfig.json", "--output", "machine-verbose"],
		// Its colors would be in the output.
		{ encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } },
	);
	const errors = stdout
		.split("\n")
		.flatMap((line) => line.match(/\{.*\}$/) ?? [])
		.map((line) => JSON.parse(line))
		.filter(({ type }) => type === "ERROR");
	expect(errors.filter(({ filename }) => filename !== "Wrong.svelte")).toEqual([]);
	const found = new Set(errors.map(({ start }) => start.line + 1));
	const lines = fs.readFileSync(path.join(here, "Wrong.svelte"), "utf8").split("\n");
	const from = lines.indexOf("</script>") + 1;
	const missed = lines.filter((line, at) => at >= from && line && !found.has(at + 1));
	expect(missed).toEqual([]);
}, 60_000);

test("an editor offers the page's component first for a name that others have too", () => {
	const root = path.resolve(import.meta.dir, "../../../examples/gallery");
	const typed = path.join(root, "src/typed.ts");
	const other = path.join(root, "src/other.ts");
	const offers = (name: string, others: string) => {
		const files = new Map([
			[typed, name],
			[other, others],
		]);
		const read = (file: string) => files.get(file) ?? ts.sys.readFile(file);
		const service = ts.createLanguageService({
			getScriptFileNames: () => [other, typed],
			getScriptVersion: () => "1",
			getScriptSnapshot: (file) => {
				const text = read(file);
				return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
			},
			getCurrentDirectory: () => root,
			getCompilationSettings: () => ({
				module: ts.ModuleKind.ESNext,
				moduleResolution: ts.ModuleResolutionKind.Bundler,
				strict: true,
				skipLibCheck: true,
				types: [],
			}),
			getDefaultLibFileName: ts.getDefaultLibFilePath,
			fileExists: (file) => files.has(file) || ts.sys.fileExists(file),
			readFile: read,
			readDirectory: ts.sys.readDirectory,
			directoryExists: ts.sys.directoryExists,
			getDirectories: ts.sys.getDirectories,
			realpath: ts.sys.realpath,
		});
		const { entries = [] } =
			service.getCompletionsAtPosition(typed, name.length, {
				includeCompletionsForModuleExports: true,
				includeCompletionsWithInsertText: true,
			}) ?? {};
		return entries.filter((one) => one.name === name && one.source).map((one) => one.source);
	};
	const page = 'import { View } from "@sveltynx/kit/components"; View;';
	const sets = ["jetpack-compose", "swift-ui"]
		.map((name, at) => `import * as set${at} from "@sveltynx/kit/${name}"; set${at};`)
		.concat('import { ui } from "@sveltynx/kit/ui"; ui;');
	for (const name of ["Text", "Button", "Switch", "Checkbox", "Slider"]) {
		for (const set of sets) {
			const found = offers(name, `${set}\n${page}`);
			expect(found[0]).toBe("@sveltynx/kit/components");
			expect(found).not.toContain("@sveltynx/kit/ui");
		}
	}
	expect(offers("ui", sets.join("\n"))).toEqual(["@sveltynx/kit/ui"]);
}, 60_000);
