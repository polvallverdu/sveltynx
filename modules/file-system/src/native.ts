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
interface Members {
	download(options: NativeValue): Promise<unknown>;
	upload(options: NativeValue): Promise<unknown>;
	stop(keep: boolean): Promise<void>;
}
const NativeTransfer = fileSystem.class<Members, []>("Transfer");

/** A download or an upload. Its native object lives from the first call until it ends. */
export class Transfer {
	#object: InstanceType<typeof NativeTransfer> | undefined;
	#isOver = false;

	#need() {
		if (isBrowser) throw refuse();
		if (this.#isOver) throw new NativeError("ERR_CANCELED", "The transfer was stopped");
		this.#object ??= new NativeTransfer();
		return this.#object;
	}
	async run<Answer>(
		method: "download" | "upload",
		options: NativeValue,
		progress?: Progress,
	): Promise<Answer> {
		const object = this.#need();
		const listening =
			progress &&
			object.addListener<{ done: number; total: number }>("progress", ({ done, total }) =>
				progress(done, total),
			);
		try {
			return (await object[method](options)) as Answer;
		} finally {
			listening?.remove();
			this.release();
		}
	}
	/** Ends it. With `keep`, what came so far stays for later. Before it starts, it never does. */
	async stop(keep = false): Promise<void> {
		if (this.#object && !this.#isOver) await this.#object.stop(keep);
		else this.#isOver = true;
	}
	/** Stops it, if it runs, and lets its native object go. */
	release(): void {
		this.#isOver = true;
		this.#object?.release();
	}
}

export function abortError(reason?: unknown): Error {
	if (reason instanceof Error) return reason;
	const error = new Error(typeof reason === "string" ? reason : "The operation was aborted");
	error.name = "AbortError";
	return error;
}
