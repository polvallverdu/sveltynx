/**
 * Tasks that the phone runs while the app has no screen: periodic work, places, pushes. The app
 * defines them in `src/tasks.ts`, which the build loads on both threads. On the main thread this
 * only keeps their names. Without a page, `Tasks.kt` and `Tasks.swift` start an engine of their own on
 * the background thread, which loads the file and runs what the phone asks for.
 */
import { nativeModule, type Subscription } from "./module.js";
import { reportError } from "./shell.js";

export interface TaskError {
	code: string | number;
	message: string;
}

export interface TaskBody<Data = unknown> {
	/** What the phone sent, such as `{ locations }`. It depends on the kind of task. */
	data: Data;
	error: TaskError | null;
	executionInfo: {
		eventId: string;
		taskName: string;
		/** @platform ios */
		appState?: "active" | "background" | "inactive";
	};
}

export type TaskExecutor<Data = unknown> = (body: TaskBody<Data>) => unknown;

interface Run extends TaskBody {
	id: number;
}

declare const lynx: { __presetData?: { sveltynxTasks?: boolean | number } } | undefined;
declare const console: { warn(...values: unknown[]): void };

const tasks = new Map<string, TaskExecutor<never>>();
// Expo's test of a call from a component: the file's own code has run once its promises run.
let isLoaded = false;
Promise.resolve().then(() => {
	isLoaded = true;
});
/** In the engine of tasks the file loads later than this one, in `runTasks`. */
let isLoading = false;

export function defineTask<Data = unknown>(name: string, executor: TaskExecutor<Data>): void {
	if (!name || typeof name !== "string") {
		console.warn("TaskManager.defineTask: 'taskName' argument must be a non-empty string.");
		return;
	}
	if (typeof executor !== "function") {
		console.warn("TaskManager.defineTask: 'task' argument must be a function.");
		return;
	}
	if (!tasks.has(name) && isLoaded && !isLoading) {
		console.warn(
			`TaskManager.defineTask: the task "${name}" was defined after the app started. Define tasks in src/tasks.ts, as the phone runs only that file when it wakes the app.`,
		);
	}
	tasks.set(name, executor as TaskExecutor<never>);
}

export const isTaskDefined = (name: string): boolean => tasks.has(name);

/** Whether this engine is the one that runs tasks, without a page. */
export const isTaskRuntime = (): boolean => {
	const flag = typeof lynx === "undefined" ? undefined : lynx?.__presetData?.sveltynxTasks;
	// Lynx on iOS bridges the native boolean in preset data as the number 1.
	return flag === true || flag === 1;
};

let listening: Subscription | undefined;

/**
 * The build calls it on the background thread with the app's `src/tasks.ts`. Only the engine without
 * a page loads that file there.
 */
export async function runTasks(load: () => Promise<unknown>): Promise<void> {
	if (!isTaskRuntime() || listening) return;
	const native = nativeModule("TaskManager");
	isLoading = true;
	try {
		await load();
	} catch (error) {
		reportError(error);
	}
	isLoading = false;
	listening = native.on<Run>("run", (run) => void execute(run));
	native.call("ready", [...tasks.keys()]);
}

async function execute({ id, data, error, executionInfo }: Run): Promise<void> {
	const native = nativeModule("TaskManager");
	const name = executionInfo.taskName;
	const executor = tasks.get(name);
	if (!executor) {
		console.warn(
			`TaskManager: Execution of "${name}" was requested but it is not defined. Defined tasks: [${[...tasks.keys()].join(", ")}]. Define it in src/tasks.ts.`,
		);
		native.call("finish", id, null, "ERR_TASK_NOT_DEFINED");
		return;
	}
	let result: unknown = null;
	let failure: string | null = null;
	try {
		result = await executor({ data, error, executionInfo } as never);
	} catch (thrown) {
		reportError(thrown);
		failure = thrown instanceof Error ? thrown.message : String(thrown);
	}
	native.call("finish", id, plain(result) as never, failure);
}

/** What a task returns crosses as JSON: a function or a cycle becomes null. */
function plain(value: unknown): unknown {
	try {
		return JSON.parse(JSON.stringify(value ?? null)) ?? null;
	} catch {
		return null;
	}
}
