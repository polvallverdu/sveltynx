/**
 * A browser runs nothing for a page that is closed, so tasks are only defined here, and the rest
 * says so, as in Expo.
 */
import { NativeError } from "sveltynx/module";
import type { TaskManagerTask } from "./types.js";

export { defineTask, isTaskDefined } from "sveltynx/tasks";
export * from "./types.js";

const unavailable = (name: string) =>
	new NativeError(
		"ERR_UNAVAILABLE",
		`The method or property TaskManager.${name} is not available on web.`,
	);

export async function isTaskRegisteredAsync(_taskName: string): Promise<boolean> {
	throw unavailable("isTaskRegisteredAsync");
}

export async function getTaskOptionsAsync<TaskOptions>(_taskName: string): Promise<TaskOptions> {
	throw unavailable("getTaskOptionsAsync");
}

export async function getRegisteredTasksAsync(): Promise<TaskManagerTask[]> {
	throw unavailable("getRegisteredTasksAsync");
}

export async function unregisterTaskAsync(_taskName: string): Promise<void> {
	throw unavailable("unregisterTaskAsync");
}

export async function unregisterAllTasksAsync(): Promise<void> {
	throw unavailable("unregisterAllTasksAsync");
}

export async function isAvailableAsync(): Promise<boolean> {
	return false;
}
