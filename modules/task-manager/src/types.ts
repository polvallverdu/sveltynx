export type {
	TaskBody as TaskManagerTaskBody,
	TaskError as TaskManagerError,
	TaskExecutor as TaskManagerTaskExecutor,
} from "sveltynx/tasks";

import type { TaskBody } from "sveltynx/tasks";

export type TaskManagerTaskBodyExecutionInfo = TaskBody["executionInfo"];

/** A task that a module registered, such as `startLocationUpdatesAsync`. */
export interface TaskManagerTask {
	taskName: string;
	/**
	 * Who runs it: `location`, `geofencing`, `backgroundTask` or `remote-notification`. Expo calls the
	 * periodic one `expo-background-task` on Android; here it is `backgroundTask` on both.
	 */
	taskType: string;
	/** The options it was registered with. */
	// biome-ignore lint/suspicious/noExplicitAny: Expo's type, each kind of task has its own.
	options: any;
}

/** @deprecated Use `TaskManagerTask`. */
export interface RegisteredTask extends TaskManagerTask {}
