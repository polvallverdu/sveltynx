/**
 * A browser runs nothing for a closed page. Periodic Background Sync exists only in Chrome, for an
 * installed web app, and runs a service worker rather than the app's code, so it is not used here.
 */
import { NativeError, type Subscription } from "sveltynx/module";
import { BackgroundTaskStatus } from "./types.js";

export * from "./types.js";

declare const console: { warn(...values: unknown[]): void };

export const getStatusAsync = async (): Promise<BackgroundTaskStatus> =>
	BackgroundTaskStatus.Restricted;

export async function registerTaskAsync(taskName: string): Promise<void> {
	console.warn(`Background tasks are not available on web. Skipped registering task: ${taskName}.`);
}

export async function unregisterTaskAsync(_taskName: string): Promise<void> {}

export async function triggerTaskWorkerForTestingAsync(): Promise<boolean> {
	return false;
}

export function addExpirationListener(_listener: () => void): Subscription {
	throw new NativeError("ERR_UNAVAILABLE", "BackgroundTask.addExpirationListener is only on iOS.");
}
