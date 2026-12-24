import { afterAll, afterEach, expect, spyOn, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addComponents } from "../src/add.js";
import { readColors } from "../src/colors.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-add-"));
const log = spyOn(console, "log").mockImplementation(() => {});
afterEach(() => void log.mockClear());
afterAll(() => {
	log.mockRestore();
	fs.rmSync(root, { recursive: true });
});
const app = (manifest = {}) => {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	fs.writeFileSync(path.join(folder, "package.json"), JSON.stringify(manifest));
	return folder;
};
const said = () => log.mock.calls.flat().join("\n");

test("says which package a component needs", () => {
	addComponents(app(), ["DatePicker", "menu"], false);
	expect(said()).toContain("components/ui/Menu.svelte");
	expect(said()).toContain("bun add @sveltynx/dialogs\n");
});

test("says nothing if the app has it, or nothing is needed", () => {
	addComponents(app({ devDependencies: { "@sveltynx/dialogs": "1" } }), ["Menu"], false);
	addComponents(app(), ["Dialog"], false);
	expect(said()).not.toContain("bun add");
});

test("copies nothing for the controls that are in the package, and says how to import them", () => {
	const folder = app();
	addComponents(folder, ["switch", "Header"], false);
	expect(said()).toContain('import { Header, Switch } from "@sveltynx/kit/components"');
	expect(fs.existsSync(path.join(folder, "src/lib/components/ui"))).toBe(false);
	addComponents(folder, ["Button", "card"], false);
	expect(fs.readdirSync(path.join(folder, "src/lib/components/ui"))).toEqual(["Card.svelte"]);
});

test("reads the app's colors for the phone's dialogs", () => {
	const folder = app();
	expect(readColors(folder)).toEqual({ light: {}, dark: {} });
	fs.mkdirSync(path.join(folder, "src"));
	fs.writeFileSync(
		path.join(folder, "src/app.css"),
		`@tailwind base;
/* --primary: #000000; */
:root,
.light { --primary: #C2410C; --card: #fff; --foreground: oklch(0.1 0 0); --other: #123456 }
.dark { --primary: #f97316; }
.card { --card: #ff0000; }`,
	);
	expect(readColors(folder)).toEqual({
		light: { primary: "#C2410C", card: "#ffffff" },
		dark: { primary: "#f97316", card: "#ffffff" },
	});
});
