function abortError(name: string, message: string): Error {
	const error = new Error(message);
	error.name = name;
	return error;
}

export class AbortSignal {
	aborted = false;
	reason: unknown = undefined;
	onabort: (() => void) | null = null;
	#listeners = new Set<() => void>();

	addEventListener(type: string, listener: () => void): void {
		if (type === "abort") this.#listeners.add(listener);
	}
	removeEventListener(type: string, listener: () => void): void {
		if (type === "abort") this.#listeners.delete(listener);
	}
	throwIfAborted(): void {
		if (this.aborted) throw this.reason;
	}
	/** @internal */
	abort(reason: unknown = abortError("AbortError", "The operation was aborted")): void {
		if (this.aborted) return;
		this.aborted = true;
		this.reason = reason;
		this.onabort?.();
		for (const listener of this.#listeners) listener();
	}
	static abort(reason?: unknown): AbortSignal {
		const signal = new AbortSignal();
		signal.abort(reason);
		return signal;
	}
	static timeout(milliseconds: number): AbortSignal {
		const signal = new AbortSignal();
		setTimeout(
			() => signal.abort(abortError("TimeoutError", "The operation timed out")),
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

export class AbortController {
	readonly signal = new AbortSignal();
	abort(reason?: unknown): void {
		this.signal.abort(reason);
	}
}
