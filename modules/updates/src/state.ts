import { createSubscriber } from "svelte/reactivity";
import type { Manifest, UpdateCheckResult, UpdateFetchResult } from "./types.js";

/** An update found or downloaded: a newer bundle, or the way back to the one the app came with. */
export type UpdateInfo =
	| { type: "new"; updateId: string; createdAt: Date; manifest: Manifest }
	| { type: "rollback"; updateId: undefined; createdAt: undefined; manifest: undefined };

/** The bundle on the screen. */
export interface CurrentlyRunningInfo {
	updateId: string | null;
	createdAt: Date | null;
	runtimeVersion: string | null;
	isEmbeddedLaunch: boolean;
	isEmergencyLaunch: boolean;
}

interface State {
	isChecking: boolean;
	isDownloading: boolean;
	isRestarting: boolean;
	availableUpdate: UpdateInfo | undefined;
	downloadedUpdate: UpdateInfo | undefined;
	checkError: Error | undefined;
	downloadError: Error | undefined;
	lastCheckForUpdateTimeSinceRestart: Date | undefined;
}

const info = (manifest: Manifest | undefined, rollback: boolean): UpdateInfo | undefined =>
	manifest
		? { type: "new", updateId: manifest.id, createdAt: new Date(manifest.createdAt), manifest }
		: rollback
			? { type: "rollback", updateId: undefined, createdAt: undefined, manifest: undefined }
			: undefined;

const asError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

/**
 * What the app has done with updates since it started, through the functions of this module. Each
 * entry, the phone's or the browser's, has one, which all its `Updates` read.
 */
export function createTracker(currentlyRunning: CurrentlyRunningInfo) {
	let state: State = {
		isChecking: false,
		isDownloading: false,
		isRestarting: false,
		availableUpdate: undefined,
		downloadedUpdate: undefined,
		checkError: undefined,
		downloadError: undefined,
		lastCheckForUpdateTimeSinceRestart: undefined,
	};
	const readers = new Set<() => void>();
	const set = (part: Partial<State>) => {
		state = { ...state, ...part };
		for (const update of readers) update();
	};
	const subscribe = createSubscriber((update) => {
		readers.add(update);
		return () => readers.delete(update);
	});
	return {
		currentlyRunning,
		read(): State {
			subscribe();
			return state;
		},
		async check(run: () => Promise<UpdateCheckResult>): Promise<UpdateCheckResult> {
			set({ isChecking: true });
			try {
				const result = await run();
				set({
					isChecking: false,
					checkError: undefined,
					lastCheckForUpdateTimeSinceRestart: new Date(),
					availableUpdate: info(result.manifest, result.isRollBackToEmbedded),
				});
				return result;
			} catch (error) {
				set({
					isChecking: false,
					checkError: asError(error),
					lastCheckForUpdateTimeSinceRestart: new Date(),
				});
				throw error;
			}
		},
		async fetch(run: () => Promise<UpdateFetchResult>): Promise<UpdateFetchResult> {
			set({ isDownloading: true });
			try {
				const result = await run();
				const downloaded = info(result.manifest, result.isRollBackToEmbedded);
				set({
					isDownloading: false,
					downloadError: undefined,
					downloadedUpdate: downloaded ?? state.downloadedUpdate,
				});
				return result;
			} catch (error) {
				set({ isDownloading: false, downloadError: asError(error) });
				throw error;
			}
		},
		restarting() {
			set({ isRestarting: true });
		},
	};
}

export type Tracker = ReturnType<typeof createTracker>;

/** What `Updates` is made of. */
export class UpdatesBase {
	#tracker: Tracker;

	constructor(tracker: Tracker) {
		this.#tracker = tracker;
	}

	/** The bundle on the screen. It does not change until the app starts again. */
	get currentlyRunning(): CurrentlyRunningInfo {
		return this.#tracker.currentlyRunning;
	}
	/** Whether the last check found something. */
	get isUpdateAvailable(): boolean {
		return this.#tracker.read().availableUpdate !== undefined;
	}
	/** Whether something was downloaded, which the app uses from its next start or `reloadAsync`. */
	get isUpdatePending(): boolean {
		return this.#tracker.read().downloadedUpdate !== undefined;
	}
	get isChecking(): boolean {
		return this.#tracker.read().isChecking;
	}
	get isDownloading(): boolean {
		return this.#tracker.read().isDownloading;
	}
	get isRestarting(): boolean {
		return this.#tracker.read().isRestarting;
	}
	/** What the last check found. */
	get availableUpdate(): UpdateInfo | undefined {
		return this.#tracker.read().availableUpdate;
	}
	/** What was downloaded. */
	get downloadedUpdate(): UpdateInfo | undefined {
		return this.#tracker.read().downloadedUpdate;
	}
	get checkError(): Error | undefined {
		return this.#tracker.read().checkError;
	}
	get downloadError(): Error | undefined {
		return this.#tracker.read().downloadError;
	}
	/** When this module last checked, since the app started. */
	get lastCheckForUpdateTimeSinceRestart(): Date | undefined {
		return this.#tracker.read().lastCheckForUpdateTimeSinceRestart;
	}
}
