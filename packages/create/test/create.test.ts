import { afterAll, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withoutIosShareExtension } from "../../cli/src/ios-sharing.js";
import { withoutIosWidgetExtension } from "../../cli/src/ios-widgets.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "create-sveltynx-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const create = (...args: string[]) =>
	spawnSync("node", [path.resolve(import.meta.dir, "../index.js"), ...args], {
		cwd: root,
		encoding: "utf8",
	});
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

test("makes a project with the app's own name and real versions", () => {
	const { status, stdout } = create("my-first_app", "--name", 'Ana "A"');
	expect(status).toBe(0);
	expect(stdout).toContain("cd my-first_app");
	expect(read("my-first_app/sveltynx.config.js")).toContain('name: "Ana \\"A\\""');
	expect(read("my-first_app/sveltynx.config.js")).toContain('id: "com.example.myfirstapp"');
	expect(read("my-first_app/README.md")).toStartWith('# Ana "A"\n');
	expect(read("my-first_app/package.json")).not.toMatch(/catalog:|workspace:/);
	expect(read("my-first_app/README.md")).toStartWith('# Ana "A"\n');
	expect(read("my-first_app/AGENTS.md")).toStartWith('# Ana "A"\n');
	expect(read("my-first_app/CLAUDE.md")).toBe("@AGENTS.md\n");
	expect(read("my-first_app/.gitignore")).toContain("node_modules");
	expect(read("my-first_app/android/.gitignore")).toContain(".gradle");
	expect(read("my-first_app/ios/.gitignore")).toContain("xcuserdata");
	expect(read("my-first_app/ios/App.xcodeproj/project.pbxproj")).toContain("PRODUCT_NAME");
	expect(create("my-first_app").status).toBe(1);
	expect(create("other", "--id", "no").stderr).toContain("is not an app id");
});

test.each([
	["notes", "android"],
	["notes", "ios"],
	["native", "android"],
	["native", "ios"],
])("the %s example has the template's %s project", (name, folder) => {
	const template = path.resolve(import.meta.dir, "../template", folder);
	const example = path.resolve(import.meta.dir, "../../../examples", name, folder);
	const files = fs
		.readdirSync(template, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => path.relative(template, path.join(entry.parentPath, entry.name)));
	expect(files.length).toBeGreaterThan(2);
	for (const file of files) {
		const copy = file === "gitignore" ? ".gitignore" : file;
		const actual = fs.readFileSync(path.join(example, copy));
		const expected = fs.readFileSync(path.join(template, file));
		if (name === "native" && folder === "ios" && file.endsWith("/project.pbxproj")) {
			const generated = withoutIosWidgetExtension(withoutIosShareExtension(actual.toString()));
			expect(generated).toBe(expected.toString());
		} else {
			expect(actual.equals(expected)).toBe(true);
		}
	}
});
