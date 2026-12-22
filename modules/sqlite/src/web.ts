/// <reference lib="dom" />
import { NativeError } from "sveltynx/module";
import { usesFiles } from "./calls.js";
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
/** What the worker hears first. */
export interface Start {
	options: SQLiteWebOptions;
	/** The databases of the worker before this one. See `stop`. */
	databases: Opened[];
	waitsForPage: boolean;
}
/** What it hears later, besides calls. `isEnding` answers `mayEnd`. */
export type PageNews = { isHidden: boolean } | { isEnding: boolean } | { isWaiting: true };
/** A database that is open, with what opens it again. */
export interface Opened {
	id: number;
	path: string;
	options: object;
	users: number;
	/** The last text of each setting, such as `PRAGMA foreign_keys = ON`, by its name. */
	settings: Map<string, string>;
	statements: Map<number, string>;
	isInTransaction: boolean;
}
/** What it sends: that it has loaded, an answer, or an event. */
export type Message =
	| { ready: true }
	| ({ id: number } & Answer)
	| { changes: string }
	| { hasFiles: boolean }
	| { mayEnd: true }
	| { isInTransaction: boolean; database: number };

const SECONDS = 30;

let options: SQLiteWebOptions = {};
let worker: Worker | undefined;
let isReady = false;
let nextId = 0;
interface Waiting {
	answer: (answer: Answer) => void;
	usesFiles: boolean;
}
const waiting = new Map<number, Waiting>();
const listeners = new Set<(data: never) => void>();
const databases = new Map<number, Opened>();
/** Whether it is the turn of this tab to use the files, as far as the page knows. */
let hasFiles = false;
/** There, a worker that has to wait for its turn waits for the page too. */
const isSafari = typeof navigator !== "undefined" && /^Apple/.test(navigator.vendor ?? "");
const isFile = (id: unknown) => databases.has(id as number);

/** Says how SQLite runs in a browser. It goes before the first database opens. */
export function configureWeb(changed: SQLiteWebOptions): void {
	if (worker) throw new Error("Call configureWeb before SQLite is used for the first time");
	options = { ...options, ...changed };
}

const usesFilesNow = () => [...waiting.values()].some(({ usesFiles }) => usesFiles);

function start(): Worker {
	if (worker) return worker;
	if (typeof Worker === "undefined") {
		throw new Error(
			"@sveltynx/sqlite works in a browser, and not where the website is rendered. Use it in onMount or in an event",
		);
	}
	if (isStopped) {
		isStopped = false;
		giveUp(
			"The browser stopped this page while SQLite was at work, so it is not known whether this query ran. Its transaction did not, if it was in one",
		);
	}
	// This form is what Vite and other bundlers look for.
	const started = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
	worker = started;
	const old = [...databases.values()];
	started.postMessage({ options, databases: old, waitsForPage: isSafari } satisfies Start);
	watchPage();
	started.onmessage = ({ data }: MessageEvent<Message>) => {
		if ("ready" in data) isReady = true;
		else if ("hasFiles" in data) hasFiles = data.hasFiles;
		else if ("mayEnd" in data) {
			// Not when a call is on its way, as what comes after it may be one that ends in `Sync`.
			const isEnding = !usesFilesNow();
			if (isEnding) hasFiles = false;
			started.postMessage({ isEnding } satisfies PageNews);
		} else if ("isInTransaction" in data) {
			const database = databases.get(data.database);
			if (database) database.isInTransaction = data.isInTransaction;
		} else if ("changes" in data) {
			for (const listener of [...listeners]) {
				try {
					listener(data.changes as never);
				} catch (error) {
					reportError(error);
				}
			}
		} else {
			waiting.get(data.id)?.answer(data);
			waiting.delete(data.id);
		}
	};
	started.onerror = (event) => {
		const message = `The worker of @sveltynx/sqlite stopped. ${event.message ?? ""}`;
		stop();
		giveUp(message);
	};
	return started;
}

function stop(): void {
	worker?.terminate();
	worker = undefined;
	isReady = false;
	hasFiles = false;
}

/** Fails the calls that have no answer. */
function giveUp(message: string): void {
	const calls = [...waiting.values()];
	waiting.clear();
	for (const { answer } of calls) answer({ error: { code: "ERR_WORKER", message } });
}

const visibility = (): PageNews => ({ isHidden: document.visibilityState === "hidden" });

let isWatched = false;
/** Whether the worker ended with the page, which has not come back. */
let isStopped = false;

/** Sees to it that a page which the browser stops does not keep the files from the other tabs. */
function watchPage(): void {
	if (typeof document === "undefined") return;
	const look = () => {
		// Its databases are open again before they are needed.
		if (isStopped) start();
		else worker?.postMessage(visibility());
	};
	// The worker stops with the page, at once: it does not hear about it, and keeps what it has. When it
	// ends, the browser takes the files from it, and the next tab undoes the transaction it was in.
	const freeze = () => {
		if (!worker || !(hasFiles || usesFilesNow())) return;
		stop();
		isStopped = true;
	};
	if (!isWatched) {
		isWatched = true;
		document.addEventListener("visibilitychange", look);
		document.addEventListener("freeze", freeze);
		document.addEventListener("resume", look);
		addEventListener("pagehide", ({ persisted }) => persisted && freeze());
		addEventListener("pageshow", look);
	}
	worker?.postMessage(visibility());
}

/** The settings that belong to a connection, and not to the file. */
const SETTING =
	/\bPRAGMA\s+(foreign_keys|cache_size|cache_spill|synchronous|temp_store|recursive_triggers|case_sensitive_like|ignore_check_constraints|locking_mode|busy_timeout|query_only|automatic_index|reverse_unordered_selects|trusted_schema|secure_delete|journal_mode|journal_size_limit)\s*(=\s*[^;]+|\([^)]*\))/gi;

/** Remembers what a call that went well has opened or closed. */
function remember(method: string, args: unknown[], value: unknown): void {
	if (method === "open") {
		const [path, own, data] = args as [string, object, unknown];
		const id = value as number;
		const known = databases.get(id);
		if (known) known.users++;
		else if (path !== ":memory:" && !data) {
			databases.set(id, {
				id,
				path,
				options: own,
				users: 1,
				settings: new Map(),
				statements: new Map(),
				isInTransaction: false,
			});
		}
		return;
	}
	const database = databases.get(args[0] as number);
	if (!database) return;
	if (method === "close" && --database.users === 0) databases.delete(database.id);
	else if (method === "prepare") database.statements.set(value as number, args[1] as string);
	else if (method === "finalize") database.statements.delete(args[1] as number);
	else if ((method === "exec" || method === "query") && /pragma/i.test(args[1] as string)) {
		for (const [text, name] of (args[1] as string).matchAll(SETTING)) {
			database.settings.set((name as string).toLowerCase(), text);
		}
	}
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
	if (isSafari && !hasFiles && usesFiles(method, args, isFile)) {
		target.postMessage({ isWaiting: true } satisfies PageNews);
		throw new Error(
			"Another tab has just used SQLite. In Safari the functions that end in Sync cannot wait for it: await an async one before them, or try again in a moment",
		);
	}
	const buffer = createBuffer();
	target.postMessage({ id: nextId++, method, args, buffer } satisfies Call);
	const value = read(receive(buffer, SECONDS));
	remember(method, args, value);
	return value;
}

export const native = {
	call,
	callAsync: (method: string, ...args: unknown[]) =>
		new Promise<unknown>((resolve, reject) => {
			const id = nextId++;
			start().postMessage({ id, method, args } satisfies Call);
			const answer = (answer: Answer) => {
				try {
					const value = read(answer);
					remember(method, args, value);
					resolve(value);
				} catch (error) {
					reject(error);
				}
			};
			waiting.set(id, { answer, usesFiles: usesFiles(method, args, isFile) });
		}),
	on(_event: string, listener: (data: never) => void) {
		const own = (data: never) => listener(data);
		listeners.add(own);
		return { remove: () => void listeners.delete(own) };
	},
} as typeof phone;
