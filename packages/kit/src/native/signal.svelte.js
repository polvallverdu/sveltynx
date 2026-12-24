import { untrack } from "svelte";

/**
 * A value whose readers run again when it changes. It is Svelte's own state, so that while a screen
 * waits for an `await` in it, what is shown keeps reading the value from before.
 * @template T
 */
export class Signal {
	#value = $state.raw();

	/** @param {T} value */
	constructor(value) {
		this.#value = value;
	}
	/** @returns {T} */
	get value() {
		return this.#value;
	}
	/** @param {T} value */
	set value(value) {
		this.#value = value;
	}
	/** Reads it without running again. @returns {T} */
	peek() {
		return untrack(() => this.#value);
	}
}
