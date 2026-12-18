import { device } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";
import { createTracker, UpdatesBase } from "./state.js";
import type { Manifest, UpdateCheckResult, UpdateFetchResult } from "./types.js";

export type { CurrentlyRunningInfo, UpdateInfo } from "./state.js";
export type { Manifest, UpdateCheckResult, UpdateFetchResult } from "./types.js";

interface About {
	isEnabled: boolean;
	updateId: string | null;
	createdAt: number | null;
	runtimeVersion: string | null;
	isEmbeddedLaunch: boolean;
	isEmergencyLaunch: boolean;
}
/** Null if there is nothing new. Its `id` is null if the app goes back to the bundle it came with. */
type Found = { id: string | null; createdAt: number | null } | null;

const updates = nativeModule("Updates");
const about: About = updates.isAvailable
	? updates.call("about")
	: {
			isEnabled: false,
			updateId: null,
			createdAt: null,
			runtimeVersion: null,
			isEmbeddedLaunch: true,
			isEmergencyLaunch: false,
		};

/** Whether this app gets updates. An app in development does not. */
export const isEnabled = about.isEnabled;
/** Which bundle is on the screen. */
export const updateId = about.updateId;
/** When that bundle was built. */
export const createdAt = about.createdAt === null ? null : new Date(about.createdAt);
/** Names the app's native code. The app only takes bundles that were made for the same one. */
export const runtimeVersion = about.runtimeVersion;
/** Whether it is the bundle that the app was installed with. */
export const isEmbeddedLaunch = about.isEmbeddedLaunch;
/** Whether the app went back to an older bundle just now, as the newest one did not start. */
export const isEmergencyLaunch = about.isEmergencyLaunch;

const manifest = (found: Found): Manifest | undefined =>
	found?.id
		? {
				id: found.id,
				createdAt: new Date(Number(found.createdAt)).toISOString(),
				runtimeVersion: String(runtimeVersion),
			}
		: undefined;

/** Asks the website whether it has another version. It downloads nothing. */
async function checkNow(): Promise<UpdateCheckResult> {
	const found = await updates.callAsync<Found>("check");
	const update = manifest(found);
	if (update) return { isAvailable: true, isRollBackToEmbedded: false, manifest: update };
	return { isAvailable: false, isRollBackToEmbedded: found !== null, manifest: undefined };
}

/** Downloads the website's version. The app uses it from its next start, or from `reloadAsync`. */
async function fetchNow(): Promise<UpdateFetchResult> {
	const found = await updates.callAsync<Found>("fetch");
	const update = manifest(found);
	if (update) return { isNew: true, isRollBackToEmbedded: false, manifest: update };
	return { isNew: false, isRollBackToEmbedded: found !== null, manifest: undefined };
}

/** Starts the app's pages again, with the newest version that was downloaded. */
async function reloadNow(): Promise<void> {
	// The desktop host has no synchronous calls; it reloads once it has answered.
	if (device.platform === "desktop") await updates.callAsync("reload");
	else updates.call("reload");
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
