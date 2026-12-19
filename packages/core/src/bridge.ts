/**
 * Calls the background thread, which has what the main thread lacks: `fetch` and the phone's own
 * functions. `background.ts` answers.
 */
interface Context {
	addEventListener(type: string, listener: (event: { data: unknown }) => void): void;
	dispatchEvent(event: { type: string; data: unknown }): void;
}

declare const lynx: { getJSContext(): Context };

export interface Calls {
	fetch(request: FetchRequest): FetchResponse;
	desktopModule(request: { module: string; method: string; args: unknown[] }): unknown;
	/** A method of the app's own `SveltynxModule`. */
	phone(method: string, ...args: unknown[]): unknown;
}
export interface FetchRequest {
	url: string;
	method: string;
	headers: [string, string][];
	body?: string | Base64;
}
export interface FetchResponse {
	url: string;
	status: number;
	statusText: string;
	headers: [string, string][];
	body: string | Base64;
}
/** Bytes that are not text, as an `ArrayBuffer` does not get to the other thread. */
export interface Base64 {
	base64: string;
}

const waiting = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
let context: Context | undefined;
let lastId = 0;

function connect(): Context {
	const connected = lynx.getJSContext();
	connected.addEventListener("sveltynx:answer", ({ data }) => {
		const { id, result, error } = data as { id: number; result?: unknown; error?: string };
		const call = waiting.get(id);
		waiting.delete(id);
		if (error === undefined) call?.resolve(result);
		else call?.reject(new TypeError(error));
	});
	return connected;
}

/** Where `background.ts` puts its calls, so that code on the background thread makes them itself. */
export const DIRECT = Symbol.for("sveltynx.calls");

export function onDesktopModuleEvent(listener: (data: unknown) => void): void {
	context ??= connect();
	context.addEventListener("sveltynx:module-event", ({ data }) => listener(data));
}

export function call<Name extends keyof Calls>(
	name: Name,
	...args: Parameters<Calls[Name]>
): Promise<ReturnType<Calls[Name]>> {
	const direct = (globalThis as { [DIRECT]?: Record<string, (...args: unknown[]) => unknown> })[
		DIRECT
	];
	if (direct)
		return Promise.resolve().then(() => direct[name]?.(...args) as ReturnType<Calls[Name]>);
	context ??= connect();
	const id = ++lastId;
	return new Promise((resolve, reject) => {
		waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
		context?.dispatchEvent({ type: "sveltynx:call", data: { id, name, args } });
	});
}
