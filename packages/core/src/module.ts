/**
 * Calls native modules: the Kotlin and Swift classes that packages such as `@sveltynx/haptics` add
 * to the app. `Modules.kt` and `Modules.swift` answer, on the same thread the app runs on, so a
 * call returns its value like any other function.
 */
import { createSubscriber } from "svelte/reactivity";
import { call as backgroundCall, onDesktopModuleEvent } from "./bridge.js";
import { fromBase64, toBase64 } from "./bytes.js";
import { LynxNode } from "./node.js";
import { reportError, startProps } from "./shell.js";

export { fromBase64, toBase64 };

/** What the phone's side can take and give. `undefined` gets there as `null`. */
export type NativeValue =
	| SharedObject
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

/**
 * A permission that a component can read, made of a module's two functions. Each module has its
 * own, such as `CalendarPermission`, as each module asks only for its own permissions.
 *
 * ```ts
 * const permission = new CalendarPermission();
 * // {#if !permission.granted}<button ontap={() => permission.request()}>...
 * ```
 */
export class Permission<Response extends PermissionResponse = PermissionResponse> {
	#current: Response | null = null;
	#update: (() => void) | undefined;
	#methods: { get: () => Promise<Response>; request: () => Promise<Response> };
	// Each time a component starts to read it, it asks the phone again, as the user may have changed
	// the answer in the settings. A function that a platform does not have throws: it stays unknown.
	#subscribe = createSubscriber((update) => {
		this.#update = update;
		this.refresh().catch(() => {});
		return () => {
			this.#update = undefined;
		};
	});

	constructor(methods: { get: () => Promise<Response>; request: () => Promise<Response> }) {
		this.#methods = methods;
	}

	/** The phone's answer, `null` until it gives one. */
	get current(): Response | null {
		this.#subscribe();
		return this.#current;
	}

	/** Whether the app has it. `false` until the phone answers. */
	get granted(): boolean {
		return this.current?.granted ?? false;
	}

	/** Asks the user, if the phone still may, and keeps the answer. */
	request(): Promise<Response> {
		return this.#methods.request().then((response) => this.#keep(response));
	}

	/** Asks the phone for the answer it has, and keeps it. */
	refresh(): Promise<Response> {
		return this.#methods.get().then((response) => this.#keep(response));
	}

	#keep(response: Response): Response {
		this.#current = response;
		this.#update?.();
		return response;
	}
}

export interface NativeModule {
	/** Whether the installed app has the module. */
	readonly isAvailable: boolean;
	/** Runs a `function` of the module now, and returns its value. The screen waits for it. */
	call<Value = unknown>(method: string, ...args: NativeValue[]): Value;
	/** Runs an `asyncFunction` of the module, away from the thread that draws. */
	callAsync<Value = unknown>(method: string, ...args: NativeValue[]): Promise<Value>;
	/** Listens to what the module tells with `emit`. */
	on<Data = unknown>(event: string, listener: (data: Data) => void): Subscription;
	/**
	 * A class of native objects that the module declares with `sharedClass`. Its methods and
	 * properties are those the native class has, which `Members` describes:
	 *
	 * ```ts
	 * const Counter = nativeModule("Echo").class<{ count: number; add(by: number): number }, [start: number]>("Counter");
	 * ```
	 */
	class<Members extends object = object, Args extends NativeValue[] = NativeValue[]>(
		name: string,
	): SharedObjectClass<Members, Args>;
}

export interface SharedObjectClass<Members extends object, Args extends NativeValue[]> {
	new (...args: Args): SharedObject & Members;
	readonly prototype: SharedObject & Members;
}

interface Answer {
	value?: unknown;
	/** Whether something in the value has to be decoded, such as bytes. */
	bytes?: boolean;
	error?: { code: string; message: string };
}
interface Engine {
	module?(name: string): Invoker | undefined;
}
interface Invoker {
	invoke(method: string, ...args: unknown[]): unknown;
}
declare const lynx: Engine | undefined;
/** The background thread's way to the same modules. Tasks run there. */
declare const NativeModules:
	| Record<string, Record<string, (...args: unknown[]) => unknown>>
	| undefined;

const BYTES = "$bytes";
const OBJECT = "$object";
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
	if (value instanceof SharedObject) return { [OBJECT]: idOf(value) };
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
	if (typeof items[OBJECT] === "number") return adopt(items[OBJECT], String(items.$class));
	if (Array.isArray(items[TEXT])) return items[TEXT].join("\0");
	for (const key of Object.keys(items)) items[key] = decode(items[key]);
	return items;
}

let background: Invoker | undefined;
function native(): Invoker | undefined {
	const engine = typeof lynx === "undefined" ? undefined : lynx;
	if (engine?.module) return engine.module("SveltynxModules");
	if (background) return background;
	const modules = typeof NativeModules === "undefined" ? undefined : NativeModules?.SveltynxModules;
	if (!modules) return undefined;
	background = { invoke: (method, ...args) => modules[method]?.(...args) };
	return background;
}

function read(answer: unknown, module: string): unknown {
	// The engine gives null when the app has no modules at all, as in Lynx Explorer.
	const { value, bytes, error } = (answer ?? { error: missing(module) }) as Answer;
	if (error) throw new NativeError(error.code, error.message);
	return bytes ? decode(value) : value;
}
const missing = (module: string) => ({
	code: "ERR_MODULE_MISSING",
	message:
		startProps().platform === "desktop"
			? `The desktop host does not provide the native module ${module}`
			: `The installed app does not have the native module ${module}. Build it again with "sveltynx android" or "sveltynx ios"`,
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

/** Adds a listener under `key`. `observe` tells native code when the first comes and the last goes. */
function listen(
	key: string,
	listener: (data: never) => void,
	observe: (on: boolean) => void,
	start = wait,
) {
	let heard = listeners.get(key);
	if (!heard) {
		heard = new Set();
		listeners.set(key, heard);
	}
	// One function can listen twice, and each has its own end.
	const own: Listener = (data) => listener(data);
	heard.add(own);
	if (!waiting) start();
	if (heard.size === 1) observe(true);
	return {
		remove() {
			if (!heard.delete(own) || heard.size) return;
			listeners.delete(key);
			observe(false);
		},
	};
}

/** The engine calls a function once, so each batch of events hands over the next one. */
function wait(): void {
	waiting = true;
	native()?.invoke("wait", (batch: { name: string; data: Answer }[]) => {
		wait();
		for (const { name, data } of batch) notify(name, data);
	});
}

function notify(name: string, data: Answer): void {
	const value = read(data, name) as never;
	for (const listener of [...(listeners.get(name) ?? [])]) {
		try {
			listener(value);
		} catch (error) {
			reportError(error);
		}
	}
}

const desktopSnapshots = new Map<string, Record<string, unknown>>();

function connectDesktopEvents(): void {
	waiting = true;
	onDesktopModuleEvent((event) => {
		const { name, data, snapshot } = event as {
			name: string;
			data: Answer;
			snapshot?: { module: string; values: Record<string, unknown> };
		};
		if (snapshot) desktopSnapshots.set(snapshot.module, snapshot.values);
		notify(name, data);
	});
}

export function nativeModule(name: string): NativeModule {
	const { desktopModules, desktopConstants, desktopSync } = startProps();
	const initial = Object.hasOwn(desktopConstants ?? {}, name)
		? desktopConstants?.[name]
		: undefined;
	const call = (method: string, ...args: NativeValue[]) => {
		const constants = desktopSnapshots.get(name) ?? initial;
		if (!args.length && constants && Object.hasOwn(constants, method)) return constants[method];
		if (desktopModules) {
			if (desktopSync && desktopModules.includes(name) && typeof lynx !== "undefined") {
				const request = JSON.stringify({ module: name, method, args: args.map(encode) });
				const answer = lynx?.module?.("SveltynxDesktopSync")?.invoke("call", request);
				if (typeof answer === "string") return read(JSON.parse(answer), name);
			}
			throw new NativeError(
				"ERR_UNAVAILABLE",
				`Desktop ${name}.${method} has no synchronous implementation`,
			);
		}
		return read(native()?.invoke("call", name, method, args.map(encode)), name);
	};
	return {
		get isAvailable() {
			if (desktopModules) return desktopModules.includes(name) || initial !== undefined;
			return native()?.invoke("has", name) === true;
		},
		call: call as NativeModule["call"],
		callAsync: ((method: string, ...args: NativeValue[]) => {
			if (desktopModules) {
				if (!desktopModules.includes(name)) {
					const { code, message } = missing(name);
					return Promise.reject(new NativeError(code, message));
				}
				return backgroundCall("desktopModule", {
					module: name,
					method,
					args: args.map(encode),
				}).then((result) => read(result, name));
			}
			return new Promise<unknown>((resolve, reject) => {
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
			});
		}) as NativeModule["callAsync"],
		on(event, listener) {
			if (desktopModules?.includes(name)) {
				return listen(
					`${name}.${event}`,
					listener,
					(on) => {
						void backgroundCall("desktopModule", {
							module: name,
							method: "$observe",
							args: [event, on],
						})
							.then((answer) => read(answer, name))
							.catch(reportError);
					},
					connectDesktopEvents,
				);
			}
			if (desktopModules) {
				const { code, message } = missing(name);
				throw new NativeError(code, message);
			}
			return listen(`${name}.${event}`, listener, (on) => {
				if (on) read(native()?.invoke("observe", name, event, true), name);
				else native()?.invoke("observe", name, event, false);
			});
		},
		class: (className) => classOf(name, className) as never,
	};
}

const ID = Symbol("id");
const classes = new Map<string, typeof SharedObject>();
const names = new Map<unknown, { module: string; name: string; ready?: boolean }>();
const ADOPT = Symbol();
/** One instance for each number, held weakly where the engine can. */
const canForget = typeof WeakRef === "function" && typeof FinalizationRegistry === "function";
const instances = new Map<number, SharedObject | WeakRef<SharedObject>>();
const forgotten = canForget
	? new FinalizationRegistry<{ id: number; ref: WeakRef<SharedObject> }>(({ id, ref }) => {
			// The number may have a new instance by now, which still holds the object.
			if (instances.get(id) !== ref) return;
			forget(id);
		})
	: undefined;

function forget(id: number): void {
	instances.delete(id);
	for (const key of [...listeners.keys()]) if (key.startsWith(`@${id}.`)) listeners.delete(key);
	native()?.invoke("release", id);
}
const released = () => new NativeError("ERR_OBJECT_RELEASED", "This object was released");
function idOf(object: SharedObject): number {
	const id = object[ID];
	if (id === undefined) throw released();
	return id;
}

/**
 * An object that lives in native code, such as an open file. Its class comes from
 * `nativeModule(name).class(...)`. It is gone when the page is, or before with `release()`, and
 * where the engine can, also once nothing in JavaScript holds it.
 */
export class SharedObject {
	/** The number native code knows it by, until it is released. */
	private [ID]: number | undefined;

	constructor(...args: unknown[]) {
		let id: number;
		if (args[0] === ADOPT) id = args[1] as number;
		else {
			const { module, name } = describe(new.target);
			const answer = native()?.invoke(
				"create",
				module,
				name,
				args.map((arg) => encode(arg as never)),
			);
			// Not `read`, which would make another instance of the object.
			const { value, error } = (answer ?? { error: missing(module) }) as Answer;
			if (error) throw new NativeError(error.code, error.message);
			id = (value as { [OBJECT]: number })[OBJECT];
		}
		this[ID] = id;
		if (forgotten) {
			const ref = new WeakRef(this);
			instances.set(id, ref);
			// PrimJS holds an object that is its own token, so the token is the reference.
			forgotten.register(this, { id, ref }, ref);
		} else instances.set(id, this);
	}

	/** Lets the native object go. It throws `ERR_OBJECT_RELEASED` if used after. */
	release(): void {
		const id = this[ID];
		if (id === undefined) return;
		this[ID] = undefined;
		const known = instances.get(id);
		if (known && !(known instanceof SharedObject)) forgotten?.unregister(known);
		forget(id);
	}

	/** Listens to what this object tells with `emit`. */
	addListener<Data = unknown>(event: string, listener: (data: Data) => void): Subscription {
		const id = idOf(this);
		return listen(`@${id}.${event}`, listener, (on) => {
			if (this[ID] === undefined) return;
			if (on) read(native()?.invoke("observeObject", id, event, true), event);
			else native()?.invoke("observeObject", id, event, false);
		});
	}
}

function classOf(module: string, name: string): typeof SharedObject {
	const key = `${module}.${name}`;
	let found = classes.get(key);
	if (!found) {
		found = class extends SharedObject {};
		Object.defineProperty(found, "name", { value: name });
		names.set(found, { module, name });
		classes.set(key, found);
	}
	return found;
}

/** The module and name of a class, or of the one it extends, with its members put in place. */
function describe(target: unknown): { module: string; name: string } {
	let type = target;
	while (type && !names.has(type)) type = Object.getPrototypeOf(type);
	const found = names.get(type);
	if (!found) throw new TypeError("A SharedObject comes from nativeModule(name).class(...)");
	if (!found.ready) {
		install((type as typeof SharedObject).prototype, found.module, found.name);
		found.ready = true;
	}
	return found;
}

interface Members {
	functions: string[];
	asyncFunctions: string[];
	getters: string[];
	setters: string[];
}
function install(prototype: object, module: string, name: string): void {
	const members = read(native()?.invoke("describe", module, name), module) as Members;
	const call = (way: string, object: SharedObject, member: string, args: unknown[]) =>
		read(
			native()?.invoke(
				way,
				idOf(object),
				member,
				args.map((arg) => encode(arg as never)),
			),
			name,
		);
	const define = (member: string, value: PropertyDescriptor) =>
		Object.defineProperty(prototype, member, { configurable: true, ...value });
	for (const member of members.functions) {
		define(member, {
			value(this: SharedObject, ...args: unknown[]) {
				return call("callObject", this, member, args);
			},
		});
	}
	for (const member of members.asyncFunctions) {
		define(member, {
			value(this: SharedObject, ...args: unknown[]) {
				return new Promise((resolve, reject) => {
					const id = idOf(this);
					native()?.invoke(
						"startObject",
						id,
						member,
						args.map((arg) => encode(arg as never)),
						(result: unknown) => {
							try {
								resolve(read(result, name));
							} catch (error) {
								reject(error);
							}
						},
					);
				});
			},
		});
	}
	for (const member of new Set([...members.getters, ...members.setters])) {
		define(member, {
			get: members.getters.includes(member)
				? function (this: SharedObject) {
						return read(native()?.invoke("get", idOf(this), member), name);
					}
				: undefined,
			// Native code says it cannot be set, which sloppy JavaScript would not.
			set(this: SharedObject, value: unknown) {
				call("set", this, member, [value]);
			},
		});
	}
}

/** The instance of an object that native code gave, the same each time while it lives. */
function adopt(id: number, className: string): SharedObject {
	const known = instances.get(id);
	const live = known instanceof SharedObject ? known : known?.deref();
	if (live) return live;
	const dot = className.indexOf(".");
	const type = classOf(className.slice(0, dot), className.slice(dot + 1));
	describe(type);
	return new type(ADOPT, id);
}

/** How many objects JavaScript holds in native code, in every page of the app. For checks. */
export function sharedObjectCount(): number {
	return (native()?.invoke("objectCount") as number | undefined) ?? 0;
}

/**
 * A value of a native object that a component can read, such as whether a player plays. While an
 * effect reads `current` it changes with each `event` of the object, and is read anew elsewhere.
 * `fromEvent` makes it of the event's data; without it the value is read again.
 */
export function objectState<Value, Data = unknown>(
	object: SharedObject,
	event: string,
	get: () => Value,
	fromEvent?: (data: Data) => Value,
): { readonly current: Value } {
	let current: Value;
	let live = false;
	const subscribe = createSubscriber((update) => {
		live = true;
		current = get();
		const subscription = object.addListener<Data>(event, (data) => {
			current = fromEvent ? fromEvent(data) : get();
			update();
		});
		return () => {
			live = false;
			subscription.remove();
		};
	});
	return {
		get current() {
			subscribe();
			if (!live) current = get();
			return current;
		},
	};
}
