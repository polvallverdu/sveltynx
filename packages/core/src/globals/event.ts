import { reportError } from "../shell.js";

export interface EventInit {
	bubbles?: boolean;
	cancelable?: boolean;
	composed?: boolean;
}

let stopped: (event: Event) => boolean;
let sendTo: (event: Event, target: EventTarget | null) => void;

/** There is no tree to go through here, so an event is heard by its target and nobody else. */
export class Event {
	readonly type: string;
	readonly bubbles: boolean;
	readonly cancelable: boolean;
	readonly composed: boolean;
	readonly timeStamp = Date.now();
	readonly isTrusted = false;
	#target: EventTarget | null = null;
	#isRunning = false;
	#isStopped = false;
	#isPrevented = false;

	static {
		stopped = (event) => event.#isStopped;
		sendTo = (event, target) => {
			if (target) event.#target = target;
			event.#isRunning = target !== null;
			event.#isStopped = false;
		};
	}

	constructor(type: string, init: EventInit = {}) {
		this.type = String(type);
		this.bubbles = init.bubbles ?? false;
		this.cancelable = init.cancelable ?? false;
		this.composed = init.composed ?? false;
	}
	get target(): EventTarget | null {
		return this.#target;
	}
	get currentTarget(): EventTarget | null {
		return this.#isRunning ? this.#target : null;
	}
	get eventPhase(): number {
		return this.#isRunning ? 2 : 0;
	}
	get defaultPrevented(): boolean {
		return this.#isPrevented;
	}
	composedPath(): EventTarget[] {
		return this.#isRunning && this.#target ? [this.#target] : [];
	}
	preventDefault(): void {
		if (this.cancelable) this.#isPrevented = true;
	}
	stopPropagation(): void {}
	stopImmediatePropagation(): void {
		this.#isStopped = true;
	}
}

export class CustomEvent<Detail = unknown> extends Event {
	readonly detail: Detail | null;
	constructor(type: string, init: EventInit & { detail?: Detail } = {}) {
		super(type, init);
		this.detail = init.detail ?? null;
	}
}

export class MessageEvent<Data = unknown> extends Event {
	readonly data: Data | null;
	readonly origin: string;
	readonly lastEventId: string;
	readonly source: unknown;
	readonly ports: readonly unknown[];
	constructor(
		type: string,
		init: EventInit & {
			data?: Data;
			origin?: string;
			lastEventId?: string;
			source?: unknown;
			ports?: readonly unknown[];
		} = {},
	) {
		super(type, init);
		this.data = init.data ?? null;
		this.origin = init.origin ?? "";
		this.lastEventId = init.lastEventId ?? "";
		this.source = init.source ?? null;
		this.ports = init.ports ?? [];
	}
}

export class CloseEvent extends Event {
	readonly code: number;
	readonly reason: string;
	readonly wasClean: boolean;
	constructor(
		type: string,
		init: EventInit & { code?: number; reason?: string; wasClean?: boolean } = {},
	) {
		super(type, init);
		this.code = init.code ?? 0;
		this.reason = init.reason ?? "";
		this.wasClean = init.wasClean ?? false;
	}
}

export type EventListener = ((event: never) => unknown) | { handleEvent(event: never): unknown };
export interface ListenerOptions {
	once?: boolean;
	capture?: boolean;
	passive?: boolean;
	/** Ends the listening when it aborts. */
	signal?: { readonly aborted: boolean; addEventListener: EventTarget["addEventListener"] } | null;
}
interface Listener {
	type: string;
	callback: EventListener;
	capture: boolean;
	once: boolean;
	isGone: boolean;
}

const isCapture = (options?: boolean | ListenerOptions) =>
	typeof options === "object" ? options.capture === true : options === true;

export class EventTarget {
	#listeners: Listener[] = [];

	addEventListener(
		type: string,
		callback: EventListener | null,
		options?: boolean | ListenerOptions,
	): void {
		const { once = false, signal } = typeof options === "object" ? options : {};
		const capture = isCapture(options);
		if (!callback || signal?.aborted || this.#find(type, callback, capture)) return;
		this.#listeners.push({ type, callback, capture, once, isGone: false });
		signal?.addEventListener("abort", () => this.removeEventListener(type, callback, capture), {
			once: true,
		});
	}
	removeEventListener(
		type: string,
		callback: EventListener | null,
		options?: boolean | ListenerOptions,
	): void {
		const listener = callback && this.#find(type, callback, isCapture(options));
		if (!listener) return;
		listener.isGone = true;
		this.#listeners = this.#listeners.filter((other) => other !== listener);
	}
	#find(type: string, callback: EventListener, capture: boolean): Listener | undefined {
		return this.#listeners.find(
			(one) => one.type === type && one.callback === callback && one.capture === capture,
		);
	}

	/** Returns whether nobody prevented what the event stands for. */
	dispatchEvent(event: Event): boolean {
		sendTo(event, this);
		for (const listener of this.#listeners.filter(({ type }) => type === event.type)) {
			const { type, callback, capture, once } = listener;
			if (listener.isGone) continue;
			if (once) this.removeEventListener(type, callback, capture);
			try {
				if (typeof callback === "function") callback.call(this as never, event as never);
				else callback.handleEvent(event as never);
			} catch (error) {
				// One listener's mistake does not keep the others from hearing it.
				reportError(error);
			}
			if (stopped(event)) break;
		}
		sendTo(event, null);
		return !event.defaultPrevented;
	}
}

/** Gives a class `onmessage` and the like. Each is heard in the order it was set. */
export function addHandlers(target: EventTarget, types: string[]): void {
	for (const type of types) {
		const key = `$on${type}`;
		type Held = { handler: EventListener; listener: EventListener } | null | undefined;
		Object.defineProperty(target, `on${type}`, {
			configurable: true,
			enumerable: true,
			get(this: Record<string, Held>) {
				return this[key]?.handler ?? null;
			},
			set(this: EventTarget & Record<string, Held>, handler: unknown) {
				const held = this[key];
				if (typeof handler !== "function") {
					if (held) this.removeEventListener(type, held.listener);
					this[key] = null;
				} else if (held) held.handler = handler as EventListener;
				else {
					const fresh = {
						handler: handler as EventListener,
						listener: (event: never) =>
							(fresh.handler as (event: never) => unknown).call(this as never, event),
					};
					Object.defineProperty(this, key, { value: fresh, writable: true });
					this.addEventListener(type, fresh.listener);
				}
			},
		});
	}
}
