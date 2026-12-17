/// <reference lib="dom" />
import { fetchBase } from "sveltynx/globals/fetch";
import { NativeError, type NativeValue, nativeModule } from "sveltynx/module";

export const fileSystem = nativeModule("FileSystem");
declare const lynx: unknown;
export const isBrowser = typeof lynx === "undefined";
export const hasFolders = !isBrowser && fileSystem.isAvailable;

const refuse = () =>
	new NativeError("ERR_UNAVAILABLE", "A browser has no folders for an app. Use them on the phone");

export function call<Value = void>(method: string, ...args: NativeValue[]): Value {
	if (isBrowser) throw refuse();
	return fileSystem.call(method, ...args);
}
export async function callAsync<Value = void>(
	method: string,
	...args: NativeValue[]
): Promise<Value> {
	if (isBrowser) throw refuse();
	return fileSystem.callAsync(method, ...args);
}

interface Folders {
	document: string;
	cache: string;
	bundle: string;
}
let found: Folders | undefined;
/** A page on the server can name a file too, so there the folders have names that lead nowhere. */
export const folders = (): Folders => {
	found ??= isBrowser
		? {
				document: "file:///document/",
				cache: "file:///cache/",
				bundle: "file:///bundle/",
			}
		: call<Folders>("folders");
	return found;
};

/** What native code says about a file or a folder. Times are in milliseconds. */
export interface Stat {
	exists: boolean;
	isDirectory: boolean;
	size: number | null;
	modificationTime: number | null;
	creationTime: number | null;
	type: string | null;
	/** Only for Android's `content://`, whose address does not have it. */
	name: string | null;
}

/** Where a request goes, as `fetch` understands it: `/photos` is on the app's own server. */
export function request(url: string, headers: Record<string, string> = {}) {
	if (isBrowser) throw refuse();
	const base = fetchBase();
	return {
		url: new URL(url, base).href,
		// SvelteKit refuses a form that does not say where it comes from.
		headers: { ...(base && { origin: new URL(base).origin }), ...headers },
	};
}

type Progress = (done: number, total: number) => void;
const listeners = new Map<number, Progress>();
let isListening = false;
let lastId = 0;

/** A download or an upload. Native code knows it by its number. */
export class Transfer {
	readonly #id = ++lastId;

	async run<Answer>(method: string, options: NativeValue, progress?: Progress): Promise<Answer> {
		if (progress) {
			if (!isListening && !isBrowser) {
				isListening = true;
				fileSystem.on<{ id: number; done: number; total: number }>(
					"progress",
					({ id, done, total }) => listeners.get(id)?.(done, total),
				);
			}
			listeners.set(this.#id, progress);
		}
		try {
			return await callAsync<Answer>(method, this.#id, options);
		} finally {
			listeners.delete(this.#id);
		}
	}
	/** Ends it. With `keep`, what came so far stays for later. */
	stop(keep = false): Promise<void> {
		return callAsync("stop", this.#id, keep);
	}
}

export function abortError(reason?: unknown): Error {
	if (reason instanceof Error) return reason;
	const error = new Error(typeof reason === "string" ? reason : "The operation was aborted");
	error.name = "AbortError";
	return error;
}
