import type { UpdateCheckResult, UpdateFetchResult } from "./types.js";

export type { Manifest, UpdateCheckResult, UpdateFetchResult } from "./types.js";

declare const location: { reload(): void };

// A website is always the newest version of itself.
export const isEnabled = false;
export const updateId = null as string | null;
export const createdAt = null as Date | null;
export const runtimeVersion = null as string | null;
export const isEmbeddedLaunch = true as boolean;
export const isEmergencyLaunch = false as boolean;

export async function checkForUpdateAsync(): Promise<UpdateCheckResult> {
	return { isAvailable: false, isRollBackToEmbedded: false, manifest: undefined };
}

export async function fetchUpdateAsync(): Promise<UpdateFetchResult> {
	return { isNew: false, isRollBackToEmbedded: false, manifest: undefined };
}

export async function reloadAsync(): Promise<void> {
	location.reload();
}
