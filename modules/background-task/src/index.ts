/**
 * Runs the app's tasks now and then, also when it is closed: WorkManager on Android, BGTaskScheduler
 * on iOS. All tasks run together, as often as the one with the shortest interval asks.
 */
import * as TaskManager from "@sveltynx/task-manager";
import { nativeModule, type Subscription } from "sveltynx/module";
import { type BackgroundTaskOptions, BackgroundTaskStatus } from "./types.js";

export * from "./types.js";

const native = nativeModule("BackgroundTask");
let warned = false;

function validate(name: unknown): void {
	if (!name || typeof name !== "string")
		throw new TypeError("`taskName` must be a non-empty string.");
}

/** `Restricted` in the iOS Simulator and where the user turned background work off for the app. */
export const getStatusAsync = (): Promise<BackgroundTaskStatus> => native.callAsync("status");

/** The task has to be defined in `src/tasks.ts` first. */
export async function registerTaskAsync(
	taskName: string,
	options: BackgroundTaskOptions = {},
): Promise<void> {
	if (!TaskManager.isTaskDefined(taskName)) {
		throw new Error(
			`Task '${taskName}' is not defined. You must define a task using TaskManager.defineTask before registering.`,
		);
	}
	if ((await getStatusAsync()) === BackgroundTaskStatus.Restricted) {
		if (!warned) {
			console.warn(
				`Background tasks are not available here. Skipped registering task: ${taskName}.`,
			);
			warned = true;
		}
		return;
	}
	validate(taskName);
	if (await TaskManager.isTaskRegisteredAsync(taskName)) return;
	await native.callAsync("register", taskName, options);
}

export async function unregisterTaskAsync(taskName: string): Promise<void> {
	validate(taskName);
	if (!(await TaskManager.isTaskRegisteredAsync(taskName))) return;
	await TaskManager.unregisterTaskAsync(taskName);
}

/** Runs the tasks now, without a page if the app is in the background. Only in development. */
export async function triggerTaskWorkerForTestingAsync(): Promise<boolean> {
	if (process.env.NODE_ENV === "production") return false;
	return native.callAsync("trigger");
}

/** iOS ended the tasks' time. They run again later. @platform ios */
export function addExpirationListener(listener: () => void): Subscription {
	return native.on("expired", listener);
}

declare const process: { env: { NODE_ENV?: string } };
declare const console: { warn(...values: unknown[]): void };
