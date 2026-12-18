/**
 * Tasks that run while the app has no screen. Define them in `src/tasks.ts`: that is the file the
 * phone runs when it wakes the app. They run on Lynx's background thread, apart from the pages.
 */
import { nativeModule } from "sveltynx/module";
import type { TaskManagerTask } from "./types.js";

export { defineTask, isTaskDefined } from "sveltynx/tasks";
export * from "./types.js";

const native = nativeModule("TaskManager");

function validate(name: unknown): void {
	if (!name || typeof name !== "string")
		throw new TypeError("`taskName` must be a non-empty string.");
}

export async function isTaskRegisteredAsync(taskName: string): Promise<boolean> {
	validate(taskName);
	return native.callAsync("isRegistered", taskName);
}

/** The options of the function that registered the task, or `null`. */
export async function getTaskOptionsAsync<TaskOptions>(taskName: string): Promise<TaskOptions> {
	validate(taskName);
	return native.callAsync("options", taskName);
}

export const getRegisteredTasksAsync = (): Promise<TaskManagerTask[]> =>
	native.callAsync("registered");

/** Also stops what runs it, such as location updates. */
export async function unregisterTaskAsync(taskName: string): Promise<void> {
	validate(taskName);
	await native.callAsync("unregister", taskName);
}

export async function unregisterAllTasksAsync(): Promise<void> {
	await native.callAsync("unregisterAll");
}

/** `false` in an app built before this package was added. */
export async function isAvailableAsync(): Promise<boolean> {
	return native.isAvailable && native.call<boolean>("isAvailable");
}
