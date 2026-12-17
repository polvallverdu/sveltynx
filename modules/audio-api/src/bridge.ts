// The page's half of the Web Audio engine. react-native-audio-api's own TypeScript classes (in
// web-audio/) call methods of "host objects", as they would in React Native. Here each host object is a
// Proxy that turns those calls into operations for the engine (cpp/sveltynx/Bridge.cpp):
//
//   ["g", into, name, ...args]       calls a global function, such as __createAudioContext
//   ["c", into, object, name, ...args] calls a method
//   ["r", into, object, name]        reads a property
//   ["w", object, name, value]       writes a property
//   ["f", object]                    lets an object go
//
// Most calls need no answer (connect, start, a ramp), so they wait in a batch, which goes at the end of
// the current task or before the next call that needs an answer. `into` is the number the page gave the
// object an operation makes, so a new node can be used before the engine has answered.
import { nativeModule } from "sveltynx/module";
import { MEMBERS } from "./members.js";

type Op = unknown[];
type Encoded = unknown;

const engine = nativeModule("AudioApi");

/** The engine's answers to the page: the JSON, and the bytes its arrays point into. */
type Message = { json: string; bytes?: Uint8Array };

let queue: Op[] = [];
let chunks: Uint8Array[] = [];
let size = 0;
let scheduled = false;
/** Numbers the page gives; the engine gives negative ones; 0 is the global object. */
let nextNumber = 1;

const ID = Symbol("sveltynx.audio-api.id");
const proxies = new Map<number, WeakRef<object> | object>();
const canForget = typeof WeakRef === "function" && typeof FinalizationRegistry === "function";
const forgotten = canForget
	? new FinalizationRegistry<{ number: number; ref: WeakRef<object> }>(({ number, ref }) => {
			// The engine may have handed out the same object again since, under a new proxy.
			if (proxies.get(number) !== ref) return;
			proxies.delete(number);
			views.delete(number);
			constants.delete(number);
			fresh.delete(number);
			enqueue(["f", number]);
		})
	: undefined;

/** The arrays of samples that `getChannelData` gave, by buffer: copies, which go back to the engine. */
const views = new Map<number, Map<number, Float32Array>>();

const functions = new Map<number, (...args: unknown[]) => unknown>();
const functionNumbers = new WeakMap<object, number>();
let nextFunction = 1;

const promises = new Map<
	number,
	{ resolve: (value: unknown) => void; reject: (error: unknown) => void }
>();
/** What settled before the page asked about it: an answer can name a promise that already settled. */
const settled = new Map<number, [boolean, unknown]>();

function enqueue(op: Op): void {
	queue.push(op);
	if (!scheduled) {
		scheduled = true;
		queueMicrotask(() => {
			scheduled = false;
			if (queue.length === 0) return;
			try {
				send();
			} catch (error) {
				// Nothing waits for these, as in a browser, where such mistakes are thrown at once.
				console.error(error);
			}
		});
	}
}

/** How many calls went to the engine: for tests of how well the batches work. */
export const calls = { count: 0 };

/** Sends the batch, and answers with what its last operation gave. */
function send(): unknown {
	calls.count++;
	const ops = queue;
	const bytes = join();
	queue = [];
	const answer = engine.call("run", JSON.stringify(ops), bytes) as Message;
	return decode(JSON.parse(answer.json), answer.bytes, true);
}

/** Runs an operation now, with whatever waits before it. */
function now(op: Op): unknown {
	queue.push(op);
	return send();
}

function join(): Uint8Array | undefined {
	if (size === 0) return undefined;
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		offset = align(offset);
		bytes.set(chunk, offset);
		offset += chunk.length;
	}
	chunks = [];
	size = 0;
	return bytes;
}

const align = (offset: number) => Math.ceil(offset / 8) * 8;

/** Adds bytes to the batch, and gives where they start. */
function attach(bytes: Uint8Array): number {
	const offset = align(size);
	chunks.push(bytes);
	size = offset + bytes.length;
	return offset;
}

function encode(value: unknown): Encoded {
	switch (typeof value) {
		case "undefined":
			return { $u: 0 };
		case "number":
			return Number.isFinite(value)
				? value
				: { $n: Number.isNaN(value) ? "NaN" : value > 0 ? "Infinity" : "-Infinity" };
		case "string":
		case "boolean":
			return value;
		case "function": {
			let number = functionNumbers.get(value);
			if (number === undefined) {
				number = nextFunction++;
				functionNumbers.set(value, number);
				functions.set(number, value as (...args: unknown[]) => unknown);
			}
			return { $fn: number };
		}
		case "object":
			break;
		default:
			throw new TypeError(`The audio engine takes no ${typeof value}`);
	}
	if (value === null) return null;
	const number = (value as { [ID]?: number })[ID];
	if (number !== undefined) {
		giveBack(number);
		return { $o: number };
	}
	if (value instanceof Float32Array) {
		return {
			$f: [
				attach(new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice()),
				value.length,
			],
		};
	}
	if (ArrayBuffer.isView(value)) {
		// Another typed array, such as the bytes of a file to decode.
		const each = (value as unknown as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1;
		const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
		return { $v: [attach(bytes), value.byteLength, each] };
	}
	if (value instanceof ArrayBuffer) {
		return { $b: [attach(new Uint8Array(value.slice(0))), value.byteLength] };
	}
	if (Array.isArray(value)) return value.map(encode);
	const fields: Record<string, Encoded> = {};
	for (const [key, item] of Object.entries(value)) fields[key] = encode(item);
	return fields;
}

/** A buffer is about to be used: what the page wrote into its samples goes to the engine first. */
function giveBack(number: number): void {
	const channels = views.get(number);
	if (!channels) return;
	for (const [channel, samples] of channels) {
		queue.push(["c", 0, number, "copyToChannel", encode(samples), channel, 0]);
	}
}

function decode(value: unknown, bytes: Uint8Array | undefined, top = false): unknown {
	if (typeof value !== "object" || value === null) return value;
	if (Array.isArray(value)) return value.map((item) => decode(item, bytes));
	const fields = value as Record<string, unknown>;
	if (top && typeof fields.$e === "string") throw failure(fields.$e, fields.name);
	if (typeof fields.$o === "number") return proxyFor(fields.$o);
	if ("$u" in fields) return undefined;
	if (typeof fields.$n === "string") return Number(fields.$n);
	if (typeof fields.$p === "number") return promiseFor(fields.$p);
	if (Array.isArray(fields.$b)) return slice(fields.$b as [number, number], bytes).buffer;
	if (fields.$f32 === true) {
		const range = (fields.buffer as { $b: [number, number] }).$b;
		return new Float32Array(slice(range, bytes).buffer);
	}
	const plain: Record<string, unknown> = {};
	for (const [key, item] of Object.entries(fields)) plain[key] = decode(item, bytes);
	return plain;
}

function slice([offset, length]: [number, number], bytes: Uint8Array | undefined): Uint8Array {
	if (!bytes || offset + length > bytes.length)
		throw new Error("The audio engine answered with bytes it did not send");
	return bytes.slice(offset, offset + length);
}

/** An error of the engine, with the name upstream's classes and the Web Audio spec use. */
function failure(message: string, name: unknown): Error {
	const error = new Error(message);
	error.name = typeof name === "string" ? name : "Error";
	return error;
}

function promiseFor(id: number): Promise<unknown> {
	const early = settled.get(id);
	if (early) {
		settled.delete(id);
		return early[0] ? Promise.resolve(early[1]) : Promise.reject(early[1]);
	}
	return new Promise((resolve, reject) => promises.set(id, { resolve, reject }));
}

function settle(id: number, fulfilled: boolean, value: unknown): void {
	const reason = fulfilled ? value : rejection(value);
	const waiting = promises.get(id);
	if (!waiting) {
		settled.set(id, [fulfilled, reason]);
		return;
	}
	promises.delete(id);
	if (fulfilled) waiting.resolve(reason);
	else waiting.reject(reason);
}

function rejection(value: unknown): unknown {
	if (typeof value === "object" && value !== null && "message" in value) {
		const { message, name } = value as { message: unknown; name?: unknown };
		return failure(String(message), name);
	}
	return value;
}

engine.on("events", (message: Message) => {
	let events: unknown[][];
	try {
		events = decode(JSON.parse(message.json), message.bytes) as unknown[][];
	} catch (error) {
		console.error(error);
		return;
	}
	for (const [kind, ...rest] of events) {
		try {
			if (kind === "p") settle(rest[0] as number, rest[1] as boolean, rest[2]);
			else if (kind === "fn") functions.get(rest[0] as number)?.(...rest.slice(1));
			else if (kind === "error") console.error(new Error(String(rest[0])));
		} catch (error) {
			console.error(error);
		}
	}
});

/** The page's stand-in for one host object of the engine. */
function proxyFor(number: number, keep = false): object {
	const known = proxies.get(number);
	const alive = known instanceof WeakRef ? known.deref() : known;
	if (alive) return alive;
	// Properties that hold an object (an AudioParam, the listener) are the same object each time.
	const held = new Map<string, object>();
	const proxy = new Proxy(Object.create(null) as object, {
		get(_, key) {
			if (key === ID) return number;
			if (typeof key !== "string") return undefined;
			const kind = MEMBERS[key];
			switch (kind) {
				case "v":
					return (...args: unknown[]) => {
						const op = ["c", 0, number, key, ...args.map(encode)];
						if (key === "copyToChannel") keepInView(number, args);
						enqueue(op);
					};
				case "o":
					return (...args: unknown[]) => {
						const made = nextNumber++;
						enqueue(["c", made, number, key, ...args.map(encode)]);
						fresh.add(made);
						return proxyFor(made);
					};
				case "s":
					return (...args: unknown[]) => {
						giveBack(number);
						const answer = now(["c", 0, number, key, ...args.map(encode)]);
						if (key === "getChannelData" && answer instanceof Float32Array) {
							const channels = views.get(number) ?? new Map<number, Float32Array>();
							views.set(number, channels);
							channels.set(args[0] as number, answer);
						}
						return answer;
					};
				case "a":
					return (...args: unknown[]) => {
						giveBack(number);
						const answer = now(["a", 0, number, key, ...args.map(encode)]) as {
							$filled: ArrayBuffer[];
						};
						const arrays = args.filter(
							(arg) => ArrayBuffer.isView(arg) || arg instanceof ArrayBuffer,
						);
						arrays.forEach((array, i) => {
							const filled = new Uint8Array(answer.$filled[i] as ArrayBuffer);
							if (array instanceof ArrayBuffer) new Uint8Array(array).set(filled);
							else {
								const view = array as ArrayBufferView;
								new Uint8Array(view.buffer, view.byteOffset, view.byteLength).set(filled);
							}
						});
					};
				case "q": {
					let object = held.get(key);
					if (!object) {
						const made = nextNumber++;
						enqueue(["r", made, number, key]);
						fresh.add(made);
						object = proxyFor(made);
						held.set(key, object);
					}
					return object;
				}
				default:
					// "then" is asked by `await`, which must not take a host object for a promise.
					if (key === "then") return undefined;
					if (key === "currentTime") return clock(number);
					if (CONSTANTS.includes(key)) return constant(number, key);
					return now(["r", 0, number, key]);
			}
		},
		set(_, key, value) {
			if (typeof key !== "string") return false;
			held.delete(key);
			enqueue(["w", number, key, encode(value)]);
			return true;
		},
		has(_, key) {
			return key === ID || (typeof key === "string" && key in MEMBERS);
		},
	});
	if (keep || !forgotten) {
		proxies.set(number, proxy);
	} else {
		const ref = new WeakRef(proxy);
		proxies.set(number, ref);
		forgotten.register(proxy, { number, ref });
	}
	return proxy;
}

/** `copyToChannel` on a buffer whose samples the page holds: the page's copy gets them too. */
function keepInView(number: number, [source, channel, start = 0]: unknown[]): void {
	const samples = views.get(number)?.get(channel as number);
	if (!samples || !(source instanceof Float32Array)) return;
	const from = Math.max(0, Math.trunc(start as number));
	if (from >= samples.length) return;
	samples.set(source.subarray(0, samples.length - from), from);
}

/**
 * What never changes once an object is made. Upstream's classes read these for each node and
 * AudioParam, so the first read gets them for every object made since, in one call.
 */
const CONSTANTS = ["numberOfInputs", "numberOfOutputs", "defaultValue", "minValue", "maxValue"];
const constants = new Map<number, Map<string, unknown>>();
/** Objects made since the constants were last read. */
const fresh = new Set<number>();

function constant(number: number, key: string): unknown {
	const known = constants.get(number);
	if (known?.has(key)) return known.get(key);
	fresh.add(number);
	const objects = [...fresh];
	fresh.clear();
	const pairs = objects.flatMap((object) => CONSTANTS.map((name) => [object, name]));
	const values = now(["m", 0, pairs]) as unknown[];
	objects.forEach((object, i) => {
		const own = CONSTANTS.map((name, j): [string, unknown] => [
			name,
			values[i * CONSTANTS.length + j],
		]);
		constants.set(object, new Map(own));
	});
	return constants.get(number)?.get(key);
}

/**
 * A context's `currentTime`, which the classes read for each change of an AudioParam. It is asked
 * again after 2 ms, so code that waits for a time by reading it in a loop still sees it move.
 */
const clocks = new Map<number, { time: number; at: number }>();
function clock(number: number): number {
	const known = clocks.get(number);
	const at = performance.now();
	if (known && at - known.at < 2) return known.time;
	const time = now(["r", 0, number, "currentTime"]) as number;
	clocks.set(number, { time, at });
	return time;
}

/** What upstream's AudioParam did with `this.value = audioParam.value`: in the engine, with the next batch. */
export function seedParam(param: unknown, context: unknown): void {
	enqueue(["g", 0, "__seedParam", encode(param), encode(context)]);
}

/** Calls a function of the engine's global object, which makes an object that stays until the page closes. */
function global(name: string, keep: boolean, wait = false) {
	return (...args: unknown[]) => {
		const made = nextNumber++;
		const op = ["g", made, name, ...args.map(encode)];
		// One that can fail for a reason the page cannot see beforehand says so at once.
		if (wait) now(op);
		else enqueue(op);
		fresh.add(made);
		return proxyFor(made, keep);
	};
}

let rate: number | undefined;

/** The sample rate the phone's output prefers: an AudioContext without one uses it. */
export function deviceSampleRate(): number {
	rate ??= engine.call("sampleRate") as number;
	return rate;
}

/** What upstream's classes take from `globalThis`, as React Native's module would install it. */
export function install(): void {
	const scope = globalThis as Record<string, unknown>;
	if (scope.__createAudioContext) return;
	// A context plays until it is closed, as in a browser, even when the page drops it.
	scope.__createAudioContext = global("__createAudioContext", true);
	scope.__createOfflineAudioContext = global("__createOfflineAudioContext", true);
	scope.__createAudioBuffer = global("__createAudioBuffer", false);
	scope.__createDynamicsCompressor = global("__createDynamicsCompressor", false);
	scope.__createProcessorNode = global("__createProcessorNode", false, true);
	scope.__createAudioDecoder = global("__createAudioDecoder", false);
	let emitter: object | undefined;
	Object.defineProperty(scope, "__AudioEventEmitter", {
		configurable: true,
		get() {
			if (!emitter) {
				const made = nextNumber++;
				enqueue(["r", made, 0, "__AudioEventEmitter"]);
				emitter = proxyFor(made, true);
			}
			return emitter;
		},
	});
}
