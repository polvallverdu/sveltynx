/**
 * Calls native modules: the Kotlin and Swift classes that packages such as `@sveltynx/haptics` add
 * to the app. `Modules.kt` and `Modules.swift` answer, on the same thread the app runs on, so a
 * call returns its value like any other function.
 */
import { fromBase64, toBase64 } from "./bytes.js";
import { LynxNode } from "./node.js";
import { reportError, startProps } from "./shell.js";

export { fromBase64, toBase64 };

/** What the phone's side can take and give. `undefined` gets there as `null`. */
export type NativeValue =
	| null
	| undefined
	| string
	| number
	| boolean
	| Uint8Array
	| ArrayBuffer
	| readonly NativeValue[]
	| { readonly [key: string]: NativeValue };

/** What a native module throws. `code` is the one it gave, such as `ERR_CANCELED`. */
export class NativeError extends Error {
	override name = "NativeError";
	constructor(
		readonly code: string,
		message: string,
	) {
		super(message);
	}
}

export interface Subscription {
	remove(): void;
}

/** A phone's answer to a question such as "may the app use the camera?". */
export interface PermissionResponse {
	status: PermissionStatus;
	granted: boolean;
	/** Whether the phone would show the question again. If not, only its settings can change it. */
	canAskAgain: boolean;
	expires: "never";
}
export const PermissionStatus = {
	GRANTED: "granted",
	DENIED: "denied",
	UNDETERMINED: "undetermined",
} as const;
export type PermissionStatus = (typeof PermissionStatus)[keyof typeof PermissionStatus];

export interface NativeModule {
	/** Whether the installed app has the module. */
	readonly isAvailable: boolean;
	/** Runs a `function` of the module now, and returns its value. The screen waits for it. */
	call<Value = unknown>(method: string, ...args: NativeValue[]): Value;
	/** Runs an `asyncFunction` of the module, away from the thread that draws. */
	callAsync<Value = unknown>(method: string, ...args: NativeValue[]): Promise<Value>;
	/** Listens to what the module tells with `emit`. */
	on<Data = unknown>(event: string, listener: (data: Data) => void): Subscription;
}

interface Answer {
	value?: unknown;
	/** Whether something in the value has to be decoded, such as bytes. */
	bytes?: boolean;
	error?: { code: string; message: string };
}
interface Engine {
	module?(name: string): { invoke(method: string, ...args: unknown[]): unknown } | undefined;
}
declare const lynx: Engine | undefined;

const BYTES = "$bytes";
/** The engine ends a text at its first zero character, so one that has some goes as what is between them. */
const TEXT = "$text";
/** On iOS the engine takes one byte order mark off the start of a text, so a text with one gets another. */
const losesMark = startProps().platform === "ios";
const keepMark = (text: string) =>
	losesMark && text.startsWith("\ufeff") ? `\ufeff${text}` : text;

const isPlain = (value: object) => {
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
};

function encode(value: NativeValue): unknown {
	if (value === undefined) return null;
	if (typeof value === "string") {
		return value.includes("\0") ? { [TEXT]: value.split("\0").map(keepMark) } : keepMark(value);
	}
	if (typeof value !== "object" || value === null) return value;
	if (value instanceof Uint8Array) return { [BYTES]: toBase64(value) };
	if (value instanceof ArrayBuffer) return { [BYTES]: toBase64(new Uint8Array(value)) };
	if (Array.isArray(value)) return value.map(encode);
	if (!isPlain(value)) throw new TypeError("A native module takes only plain values and bytes");
	const encoded: Record<string, unknown> = {};
	for (const [key, item] of Object.entries(value)) {
		if (item !== undefined) encoded[key] = encode(item);
	}
	return encoded;
}

function decode(value: unknown): unknown {
	if (typeof value !== "object" || value === null) return value;
	if (Array.isArray(value)) return value.map(decode);
	const items = value as Record<string, unknown>;
	if (typeof items[BYTES] === "string") return fromBase64(items[BYTES]);
	if (Array.isArray(items[TEXT])) return items[TEXT].join("\0");
	for (const key of Object.keys(items)) items[key] = decode(items[key]);
	return items;
}

const native = () => (typeof lynx === "undefined" ? undefined : lynx?.module?.("SveltynxModules"));

function read(answer: unknown, module: string): unknown {
	// The engine gives null when the app has no modules at all, as in Lynx Explorer.
	const { value, bytes, error } = (answer ?? { error: missing(module) }) as Answer;
	if (error) throw new NativeError(error.code, error.message);
	return bytes ? decode(value) : value;
}
const missing = (module: string) => ({
	code: "ERR_MODULE_MISSING",
	message: `The installed app does not have the native module ${module}. Build it again with "sveltynx android" or "sveltynx ios"`,
});

/**
 * The number by which native code finds an element, with `frameOf`. It takes the event of a tap, or
 * an element from `bind:this`.
 */
export function elementId(target: unknown): number {
	const { currentTarget } = target as { currentTarget?: unknown };
	const element = currentTarget ?? target;
	if (element instanceof LynxNode && element.native) return __GetElementUniqueID(element.native);
	// What the engine puts into its events.
	const { uid } = element as { uid?: unknown };
	if (typeof uid === "number") return uid;
	throw new TypeError("This is neither an element nor the event of one");
}

type Listener = (data: never) => void;
const listeners = new Map<string, Set<Listener>>();
let waiting = false;

/** The engine calls a function once, so each batch of events hands over the next one. */
function wait(): void {
	waiting = true;
	native()?.invoke("wait", (batch: { name: string; data: Answer }[]) => {
		wait();
		for (const { name, data } of batch) {
			const value = read(data, name) as never;
			for (const listener of [...(listeners.get(name) ?? [])]) {
				try {
					listener(value);
				} catch (error) {
					reportError(error);
				}
			}
		}
	});
}

export function nativeModule(name: string): NativeModule {
	const call = (method: string, ...args: NativeValue[]) =>
		read(native()?.invoke("call", name, method, args.map(encode)), name);
	return {
		get isAvailable() {
			return native()?.invoke("has", name) === true;
		},
		call: call as NativeModule["call"],
		callAsync: ((method: string, ...args: NativeValue[]) =>
			new Promise<unknown>((resolve, reject) => {
				const answer = (result: unknown) => {
					try {
						resolve(read(result, name));
					} catch (error) {
						reject(error);
					}
				};
				const modules = native();
				// Nothing calls back if there is nobody to.
				if (modules?.invoke("has", name) !== true) return answer(null);
				modules.invoke("start", name, method, args.map(encode), answer);
			})) as NativeModule["callAsync"],
		on(event, listener) {
			const key = `${name}.${event}`;
			let heard = listeners.get(key);
			if (!heard) {
				heard = new Set();
				listeners.set(key, heard);
			}
			// One function can listen twice, and each has its own end.
			const own: Listener = (data) => listener(data);
			heard.add(own);
			if (!waiting) wait();
			if (heard.size === 1) read(native()?.invoke("observe", name, event, true), name);
			return {
				remove() {
					if (!heard.delete(own) || heard.size) return;
					native()?.invoke("observe", name, event, false);
				},
			};
		},
	};
}
