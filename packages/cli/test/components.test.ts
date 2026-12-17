import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { addComponents } from "../src/add.js";

const SOURCE = path.resolve(import.meta.dir, "../components");
const NOTES = path.resolve(import.meta.dir, "../../../examples/notes/src/lib/components/ui");
const all = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-add-"));
afterAll(() => fs.rmSync(all, { recursive: true }));

test("a component brings the ones it is made of", () => {
	const log = console.log;
	console.log = () => {};
	try {
		addComponents(all, ["search", "Select"], false);
	} finally {
		console.log = log;
	}
	const copied = fs.readdirSync(path.join(all, "src/lib/components/ui")).sort();
	expect(copied).toEqual(["Input.svelte", "Search.svelte", "Select.svelte", "Sheet.svelte"]);
});

test("the notes example's copies are the same as the components", () => {
	for (const file of fs.readdirSync(NOTES)) {
		expect(fs.readFileSync(path.join(NOTES, file), "utf8")).toBe(
			fs.readFileSync(path.join(SOURCE, file), "utf8"),
		);
	}
});
