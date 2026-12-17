import { createSubscriber } from "svelte/reactivity";
import type { Subscription } from "sveltynx/module";
import type { ResolvedSharePayload, SharePayload } from "./types.js";

export interface IncomingFunctions {
	getSharedPayloads(): SharePayload[];
	getResolvedSharedPayloadsAsync(): Promise<ResolvedSharePayload[]>;
	clearSharedPayloads(): void;
	/** Another share came while the app ran. */
	addShareListener(listener: () => void): Subscription;
}

const key = (payload: SharePayload) => `${payload.value}|${payload.mimeType}|${payload.shareType}`;
const same = (a: SharePayload[], b: SharePayload[]) =>
	a.length === b.length && a.map(key).sort().join("\n") === b.map(key).sort().join("\n");

/** What `IncomingShare` is made of: the functions of the phone or of the browser. */
export class IncomingShareBase {
	#functions: IncomingFunctions;
	#shared: SharePayload[] = [];
	#resolved: ResolvedSharePayload[] = [];
	#isResolving = false;
	#error: Error | null = null;
	#update: (() => void) | undefined;
	#subscribe: () => void;

	constructor(functions: IncomingFunctions) {
		this.#functions = functions;
		this.#subscribe = createSubscriber((update) => {
			this.#update = update;
			this.refresh();
			const subscription = functions.addShareListener(() => this.refresh());
			return () => {
				this.#update = undefined;
				subscription.remove();
			};
		});
	}

	#set(change: () => void) {
		change();
		this.#update?.();
	}

	/** What was shared, as soon as the app has it. */
	get sharedPayloads(): SharePayload[] {
		this.#subscribe();
		return this.#shared;
	}

	/** The same, read: files copied where the app can read them, and links followed. */
	get resolvedSharedPayloads(): ResolvedSharePayload[] {
		this.#subscribe();
		return this.#resolved;
	}

	get isResolving(): boolean {
		this.#subscribe();
		return this.#isResolving;
	}

	get error(): Error | null {
		this.#subscribe();
		return this.#error;
	}

	/**
	 * Looks again at what was shared. It is read again only if it changed, as following a link
	 * costs data.
	 */
	async refresh(): Promise<void> {
		let shared: SharePayload[];
		try {
			shared = this.#functions.getSharedPayloads();
		} catch (error) {
			this.#set(() => {
				this.#error = error instanceof Error ? error : new Error(String(error));
			});
			return;
		}
		if (same(shared, this.#shared)) return;
		this.#set(() => {
			this.#shared = shared;
			this.#resolved = [];
			this.#error = null;
			this.#isResolving = shared.length > 0;
		});
		if (!shared.length) return;
		try {
			const resolved = await this.#functions.getResolvedSharedPayloadsAsync();
			// Another share came meanwhile, and its own refresh reads it.
			if (shared !== this.#shared) return;
			this.#set(() => {
				this.#resolved = resolved;
			});
		} catch (error) {
			if (shared !== this.#shared) return;
			this.#set(() => {
				this.#error = error instanceof Error ? error : new Error(String(error));
			});
		} finally {
			if (shared === this.#shared) this.#set(() => (this.#isResolving = false));
		}
	}

	/** Forgets what was shared, and deletes the copies of its files. */
	clear(): void {
		this.#functions.clearSharedPayloads();
		this.#set(() => {
			this.#shared = [];
			this.#resolved = [];
			this.#isResolving = false;
			this.#error = null;
		});
	}
}
