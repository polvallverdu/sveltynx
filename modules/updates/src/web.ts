import { createTracker, UpdatesBase } from "./state.js";
import type { UpdateCheckResult, UpdateFetchResult } from "./types.js";

export type { CurrentlyRunningInfo, UpdateInfo } from "./state.js";
export type { Manifest, UpdateCheckResult, UpdateFetchResult } from "./types.js";

declare const location: { reload(): void };

// A website is always the newest version of itself.
export const isEnabled = false;
export const updateId = null as string | null;
export const createdAt = null as Date | null;
export const runtimeVersion = null as string | null;
export const isEmbeddedLaunch = true as boolean;
export const isEmergencyLaunch = false as boolean;

async function checkNow(): Promise<UpdateCheckResult> {
	return { isAvailable: false, isRollBackToEmbedded: false, manifest: undefined };
}

async function fetchNow(): Promise<UpdateFetchResult> {
	return { isNew: false, isRollBackToEmbedded: false, manifest: undefined };
}

async function reloadNow(): Promise<void> {
	location.reload();
}

const tracker = createTracker({
	updateId,
	createdAt,
	runtimeVersion,
	isEmbeddedLaunch,
	isEmergencyLaunch,
});

/** Asks the website whether it has another version. It downloads nothing. */
export const checkForUpdateAsync = (): Promise<UpdateCheckResult> => tracker.check(checkNow);

/** Downloads the website's version. The app uses it from its next start, or from `reloadAsync`. */
export const fetchUpdateAsync = (): Promise<UpdateFetchResult> => tracker.fetch(fetchNow);

/** Starts the app's pages again, with the newest version that was downloaded. */
export async function reloadAsync(): Promise<void> {
	tracker.restarting();
	await reloadNow();
}

/**
 * What the app has done with updates since it started, for a component to read, as Expo's
 * `useUpdates`: `isChecking`, `isUpdateAvailable`, `availableUpdate`, `isDownloading`,
 * `isUpdatePending`, the errors and more. It follows the calls of this module's functions.
 */
export class Updates extends UpdatesBase {
	constructor() {
		super(tracker);
	}
}
