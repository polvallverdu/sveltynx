import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findTasks, tasksEntry } from "../src/index.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-tasks-"));
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

test("an app without src/tasks.ts has no tasks", () => {
	expect(findTasks(root, undefined)).toBeUndefined();
});

test("src/tasks.ts is found, and an option names another file", () => {
	fs.mkdirSync(path.join(root, "src"), { recursive: true });
	fs.writeFileSync(path.join(root, "src", "tasks.ts"), "");
	expect(findTasks(root, undefined)).toBe(path.join(root, "src", "tasks.ts"));
	expect(findTasks(root, "jobs/all.ts")).toBe(path.join(root, "jobs", "all.ts"));
});

test("the background entry loads the tasks in the same chunk, only when asked", () => {
	const code = tasksEntry("/app/src/tasks.ts");
	expect(code).toContain('import { runTasks } from "sveltynx/tasks"');
	expect(code).toContain('runTasks(() => import(/* webpackMode: "eager" */ "/app/src/tasks.ts"))');
});
