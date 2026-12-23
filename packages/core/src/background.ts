/**
 * The background thread's entry. The app runs on the main thread, so this half of the bundle holds
 * only the bridge to what that thread lacks. `bridge.ts` calls it.
 */
import {
	type Base64,
	type Calls,
	DIRECT,
	type FetchRequest,
	type FetchResponse,
} from "./bridge.js";
import { fromBase64, toBase64 } from "./bytes.js";
import { TextDecoder, TextEncoder } from "./globals/text.js";

interface Context {
	addEventListener(type: string, listener: (event: { data: unknown }) => void): void;
	dispatchEvent(event: { type: string; data: unknown }): void;
}
// The engine passes these in. They are not properties of the global object.
declare const lynx: {
	getCoreContext?(): Context | undefined;
	fetch: typeof fetch;
	getJSModule?(name: "GlobalEventEmitter"): {
		addListener(name: string, listener: (...args: unknown[]) => void): void;
	};
};
declare const NativeModules: {
	Sveltynx?: Record<string, (...args: unknown[]) => void>;
	bridge?: { call(channel: string, data: unknown, reply: (answer: unknown) => void): void };
	nodejs?: {
		exposed?: {
			sveltynxDesktopHost?: boolean;
			sveltynxFetch?: (request: FetchRequest) => Promise<FetchResponse>;
		};
	};
};
declare function fetch(
	url: string,
	init: object,
): Promise<{
	url: string;
	status: number;
	statusText: string;
	headers: { forEach(visit: (value: string, name: string) => void): void };
	arrayBuffer(): Promise<ArrayBuffer>;
}>;
/** The engine's own, in native code. The web preview does not have it. */
declare const TextCodecHelper:
	| { decode(bytes: ArrayBuffer): string; encode(text: string): ArrayBuffer }
	| undefined;

/** The text of an answer, or its bytes if text would lose some of them. */
function read(bytes: ArrayBuffer): string | Base64 {
	const isNative = typeof TextCodecHelper !== "undefined";
	const text = isNative
		? TextCodecHelper.decode(bytes)
		: new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
	const { byteLength } = isNative ? TextCodecHelper.encode(text) : new TextEncoder().encode(text);
	// Bytes that are no letter are left out or become U+FFFD, or half of a letter.
	const isWhole = byteLength === bytes.byteLength && !/[\ufffd\ud800-\udfff]/u.test(text);
	return isWhole ? text : { base64: toBase64(new Uint8Array(bytes)) };
}

/** The methods of `SveltynxModule` that answer. The others only do something. */
const ANSWERS = new Set(["openUrl", "openSettings"]);

const calls: {
	[Name in keyof Calls]: (
		...args: Parameters<Calls[Name]>
	) => ReturnType<Calls[Name]> | Promise<ReturnType<Calls[Name]>>;
} = {
	desktopModule(request) {
		const bridge = NativeModules.bridge;
		if (!bridge) throw new Error("The desktop native module bridge is unavailable");
		if (request.method === "$observe" && !listeningForDesktopEvents) {
			lynx.getJSModule?.("GlobalEventEmitter").addListener("sveltynx:module-event", (data) => {
				context?.dispatchEvent({ type: "sveltynx:module-event", data });
			});
			listeningForDesktopEvents = true;
		}
		return new Promise((resolve) => bridge.call("sveltynx:module", request, resolve));
	},
	async fetch(request: FetchRequest): Promise<FetchResponse> {
		const hostFetch =
			typeof NativeModules === "undefined"
				? undefined
				: NativeModules.nodejs?.exposed?.sveltynxFetch;
		if (hostFetch) return hostFetch(request);
		const { url, method, headers, body } = request;
		const response = await lynx.fetch(url, {
			method,
			// Lynx looks for this name in this case only, and adds one for plain text if it finds none.
			headers: Object.fromEntries(
				headers.map(([name, value]) => [name === "content-type" ? "Content-Type" : name, value]),
			),
			...(body !== undefined && {
				body: typeof body === "string" ? body : fromBase64(body.base64).buffer,
			}),
		});
		// The phone's side reports a lost connection this way.
		if (!response.status) throw new Error(response.statusText || "Network request failed");
		const answered: [string, string][] = [];
		// Lynx tells only the address that was asked for, and native code where that led.
		let address = response.url || url;
		response.headers.forEach((value, name) => {
			if (name.toLowerCase() === "x-sveltynx-url") address = value;
			else answered.push([name, value]);
		});
		return {
			url: address,
			status: response.status,
			statusText: response.statusText,
			headers: answered,
			body: read(await response.arrayBuffer()),
		};
	},
	phone(method, ...args) {
		if (NativeModules.nodejs?.exposed?.sveltynxDesktopHost) {
			const bridge = NativeModules.bridge;
			if (!bridge) throw new Error("The desktop shell bridge is unavailable");
			return new Promise((resolve) => bridge.call("sveltynx:host", { method, args }, resolve));
		}
		const module = NativeModules.Sveltynx;
		// Lynx Explorer and the web preview do not have it.
		if (typeof module?.[method] !== "function") return undefined;
		if (!ANSWERS.has(method)) return void module[method](...args);
		return new Promise((resolve) => module[method]?.(...args, resolve));
	},
};

// Tasks run here too, where the polyfills of `fetch` and `localStorage` find these.
(globalThis as Record<symbol, unknown>)[DIRECT] = calls;

// A runtime without a page has nobody on the main thread to answer.
const context = lynx.getCoreContext?.();
let listeningForDesktopEvents = false;
context?.addEventListener("sveltynx:call", async ({ data }) => {
	const { id, name, args } = data as { id: number; name: keyof Calls; args: never };
	let answer: { result?: unknown } | { error: string };
	try {
		answer = { result: await (calls[name] as (...args: never[]) => unknown)(...(args as never[])) };
	} catch (error) {
		answer = { error: error instanceof Error ? error.message : String(error) };
	}
	context.dispatchEvent({ type: "sveltynx:answer", data: { id, ...answer } });
});

// `sveltynx dev` built the app again. `hot.ts` puts it in, on the main thread.
if (context) {
	lynx.getJSModule?.("GlobalEventEmitter").addListener("sveltynx:hot", (hash, server) => {
		context.dispatchEvent({ type: "sveltynx:hot", data: { hash, server } });
	});
}
