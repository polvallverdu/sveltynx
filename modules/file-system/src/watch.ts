import type { SharedObject } from "sveltynx/module";
import { call } from "./native.js";
import type { WatchEvent, WatchEventType, WatchOptions, WatchSubscription } from "./types.js";

/** How long a path's changes have to stop before they are told, in milliseconds. */
export const DEFAULT_DEBOUNCE_MS = 100;

interface Change {
	type: WatchEventType;
	path: string;
	isDirectory: boolean;
	nativeEventFlags: number;
	newPath: string | null;
}
const bare = (uri: string) => uri.replace(/\/+$/, "");

/** Calls `callback` for each change until `remove`, or until what it watches is gone. */
export function watch<Target>(
	uri: string,
	callback: (event: WatchEvent<Target>) => void,
	{ debounce = DEFAULT_DEBOUNCE_MS, events }: WatchOptions,
	target: (uri: string, isDirectory: boolean) => Target,
): WatchSubscription {
	const watcher = call<SharedObject>("watch", uri, { debounce });
	const subscription = watcher.addListener<Change>("change", (change) => {
		const { type, path, isDirectory, nativeEventFlags, newPath } = change;
		if (!events || events.includes(type)) {
			callback({
				type,
				target: target(path, isDirectory),
				nativeEventFlags,
				...(newPath && { newTarget: target(newPath, isDirectory) }),
			});
		}
		if ((type === "deleted" || type === "renamed") && bare(path) === bare(uri)) remove();
	});
	let removed = false;
	const remove = () => {
		if (removed) return;
		removed = true;
		subscription.remove();
		watcher.release();
	};
	return { remove };
}
