export enum BackgroundTaskStatus {
	/** Background tasks are unavailable: on the web, or where the user turned them off for the app. */
	Restricted = 1,
	Available = 2,
}

export enum BackgroundTaskResult {
	Success = 1,
	Failed = 2,
}

export type BackgroundTaskOptions = {
	/**
	 * Minutes between runs, at least. The phone chooses when: often much later, and on iOS mostly at
	 * night while charging. 12 hours by default, and 15 minutes at the least.
	 */
	minimumInterval?: number;
};
