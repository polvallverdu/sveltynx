import { DOMException } from "./dom-exception.js";
import { addHandlers, Event, EventTarget } from "./event.js";

export class AbortSignal extends EventTarget {
	aborted = false;
	reason: unknown = undefined;
	declare onabort: ((event: Event) => unknown) | null;

	throwIfAborted(): void {
		if (this.aborted) throw this.reason;
	}
	/** @internal */
	abort(reason: unknown = new DOMException("The operation was aborted", "AbortError")): void {
		if (this.aborted) return;
		this.aborted = true;
		this.reason = reason;
		this.dispatchEvent(new Event("abort"));
	}
	static abort(reason?: unknown): AbortSignal {
		const signal = new AbortSignal();
		signal.abort(reason);
		return signal;
	}
	static timeout(milliseconds: number): AbortSignal {
		const signal = new AbortSignal();
		setTimeout(
			() => signal.abort(new DOMException("The operation timed out", "TimeoutError")),
			milliseconds,
		);
		return signal;
	}
	static any(signals: Iterable<AbortSignal>): AbortSignal {
		const any = new AbortSignal();
		for (const signal of signals) {
			if (signal.aborted) any.abort(signal.reason);
			else signal.addEventListener("abort", () => any.abort(signal.reason));
		}
		return any;
	}
}
addHandlers(AbortSignal.prototype, ["abort"]);

export class AbortController {
	readonly signal = new AbortSignal();
	abort(reason?: unknown): void {
		this.signal.abort(reason);
	}
}
