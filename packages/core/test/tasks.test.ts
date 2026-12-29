import { expect, test } from "bun:test";

/**
 * The engine of background tasks, as `Tasks.kt` makes it: no page, and the modules behind
 * `NativeModules` as on Lynx's background thread.
 */
const calls: unknown[][] = [];
let deliver: ((batch: unknown[]) => void) | undefined;
const presetData: { sveltynxTasks: boolean | number } = { sveltynxTasks: false };
Object.assign(globalThis, {
	lynx: { __presetData: presetData },
	NativeModules: {
		SveltynxModules: {
			has: () => true,
			wait: (callback: typeof deliver) => {
				deliver = callback;
			},
			observe: (...args: unknown[]) => {
				calls.push(["observe", ...args]);
				return { value: null };
			},
			call: (module: string, method: string, args: unknown[]) => {
				calls.push([module, method, ...args]);
				return { value: null };
			},
		},
	},
});

const { defineTask, isTaskDefined, isTaskRuntime, runTasks } = await import("../src/tasks.js");

const run = (id: number, taskName: string, data: unknown = null) =>
	deliver?.([
		{
			name: "TaskManager.run",
			data: { value: { id, data, error: null, executionInfo: { eventId: `e${id}`, taskName } } },
		},
	]);
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
/** What `body` warns of. */
const warnings = async (body: () => unknown) => {
	const { warn } = console;
	const said: string[] = [];
	console.warn = (text: string) => said.push(text);
	try {
		await body();
	} finally {
		console.warn = warn;
	}
	return said;
};
const finished = (id: number) => calls.find((call) => call[1] === "finish" && call[2] === id);

test("keeps the names of the tasks", () => {
	defineTask("sync", async ({ data }) => ({ got: data }));
	defineTask("fails", () => {
		throw new Error("as it should");
	});
	expect(isTaskDefined("sync")).toBe(true);
	expect(isTaskDefined("other")).toBe(false);
});

test("ignores a task without a name or a function", () => {
	defineTask("", () => {});
	defineTask("nothing", undefined as never);
	expect(isTaskDefined("")).toBe(false);
	expect(isTaskDefined("nothing")).toBe(false);
});

test("loads nothing in the app's own page", async () => {
	let loaded = false;
	await runTasks(async () => {
		loaded = true;
	});
	expect(isTaskRuntime()).toBe(false);
	expect(loaded).toBe(false);
	expect(calls).toEqual([]);
});

test("in the engine of tasks, loads the file and then says which tasks it has", async () => {
	presetData.sveltynxTasks = true;
	expect(isTaskRuntime()).toBe(true);
	presetData.sveltynxTasks = 1;
	const said = await warnings(() =>
		runTasks(async () => {
			await settle();
			defineTask("late", () => "late");
		}),
	);
	expect(said).toEqual([]);
	expect(calls).toEqual([
		["observe", "TaskManager", "run", true],
		["TaskManager", "ready", ["sync", "fails", "late"]],
	]);
});

test("runs a task, and gives back what it returned", async () => {
	run(1, "sync", { n: 2 });
	await settle();
	expect(finished(1)).toEqual(["TaskManager", "finish", 1, { got: { n: 2 } }, null]);
});

test("tells that a task failed", async () => {
	const error = console.error;
	console.error = () => {};
	run(2, "fails");
	await settle();
	console.error = error;
	expect(finished(2)).toEqual(["TaskManager", "finish", 2, null, "as it should"]);
});

test("tells that a task is not defined", async () => {
	const warn = console.warn;
	console.warn = () => {};
	run(3, "gone");
	await settle();
	console.warn = warn;
	expect(finished(3)).toEqual(["TaskManager", "finish", 3, null, "ERR_TASK_NOT_DEFINED"]);
});

test("warns of a task that is defined after the file", async () => {
	const said = await warnings(() => defineTask("function", () => () => {}));
	expect(said).toEqual([expect.stringContaining('"function" was defined after the app started')]);
});

test("a result that cannot cross becomes null", async () => {
	run(4, "function");
	await settle();
	expect(finished(4)).toEqual(["TaskManager", "finish", 4, null, null]);
});
