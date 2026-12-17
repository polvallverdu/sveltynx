/// <reference lib="dom" />
import { NativeError } from "sveltynx/module";
import { type Answer, createBuffer, receive } from "./channel.js";
import type { native as phone, SQLiteWebOptions } from "./native.js";

export type { SQLiteWebOptions };

export const isWeb: boolean = true;

export const defaultDatabaseDirectory: string | null = "/";

/** What `worker.ts` gets. With `buffer` the page waits for the answer there. */
export interface Call {
	id: number;
	method: string;
	args: unknown[];
	buffer?: SharedArrayBuffer;
}
/** What it sends: that it has loaded, an answer, or an event. */
export type Message = { ready: true } | ({ id: number } & Answer) | { changes: string };

const SECONDS = 30;

let options: SQLiteWebOptions = {};
let worker: Worker | undefined;
let isReady = false;
let nextId = 0;
const waiting = new Map<number, (answer: Answer) => void>();
const listeners = new Set<(data: never) => void>();

/** Says how SQLite runs in a browser. It goes before the first database opens. */
export function configureWeb(changed: SQLiteWebOptions): void {
	if (worker) throw new Error("Call configureWeb before SQLite is used for the first time");
	options = { ...options, ...changed };
}

function start(): Worker {
	if (worker) return worker;
	if (typeof Worker === "undefined") {
		throw new Error(
			"@sveltynx/sqlite works in a browser, and not where the website is rendered. Use it in onMount or in an event",
		);
	}
	// This form is what Vite and other bundlers look for.
	const started = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
	worker = started;
	started.postMessage(options);
	started.onmessage = ({ data }: MessageEvent<Message>) => {
		if ("ready" in data) isReady = true;
		else if ("changes" in data) {
			for (const listener of [...listeners]) {
				try {
					listener(data.changes as never);
				} catch (error) {
					reportError(error);
				}
			}
		} else {
			waiting.get(data.id)?.(data);
			waiting.delete(data.id);
		}
	};
	started.onerror = (event) => {
		const message = `The worker of @sveltynx/sqlite stopped. ${event.message ?? ""}`;
		for (const answer of waiting.values()) answer({ error: { code: "ERR_WORKER", message } });
		waiting.clear();
		started.terminate();
		worker = undefined;
		isReady = false;
	};
	return started;
}

function read(answer: Answer): unknown {
	if ("error" in answer) throw new NativeError(answer.error.code, answer.error.message);
	return answer.value;
}

function call(method: string, ...args: unknown[]): unknown {
	if (method === "interrupt") {
		throw new Error("interruptSync does not work in a browser, as SQLite cannot hear it there");
	}
	const target = start();
	if (!globalThis.crossOriginIsolated) {
		throw new Error(
			'The functions of @sveltynx/sqlite that end in Sync need a page with the headers "Cross-Origin-Opener-Policy: same-origin" and "Cross-Origin-Embedder-Policy: require-corp" in a browser. The async ones work without',
		);
	}
	// It cannot load while the page waits for it.
	if (!isReady) {
		throw new Error(
			"SQLite is still loading. Wait for openDatabaseAsync once, before the functions that end in Sync",
		);
	}
	const buffer = createBuffer();
	target.postMessage({ id: nextId++, method, args, buffer } satisfies Call);
	return read(receive(buffer, SECONDS));
}

export const native = {
	call,
	callAsync: (method: string, ...args: unknown[]) =>
		new Promise<unknown>((resolve, reject) => {
			const id = nextId++;
			start().postMessage({ id, method, args } satisfies Call);
			waiting.set(id, (answer) => {
				try {
					resolve(read(answer));
				} catch (error) {
					reject(error);
				}
			});
		}),
	on(_event: string, listener: (data: never) => void) {
		const own = (data: never) => listener(data);
		listeners.add(own);
		return { remove: () => void listeners.delete(own) };
	},
} as typeof phone;
