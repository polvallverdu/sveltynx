/// <reference lib="dom" />
/** How `web.ts` waits for `worker.ts` without letting go of the page, in memory that both have. */

const WORKING = 0;
const MORE = 1;
const LAST = 2;
const GIVEN_UP = 3;
const SIZE = 1 << 20;
const JSON_TEXT = 0;
const BYTES = 1;
const FAILURE = 2;

export interface Failure {
	code: string;
	message: string;
}
export type Answer = { value: unknown } | { error: Failure };

export const createBuffer = () => new SharedArrayBuffer(8 + SIZE);

/** Whether the page no longer waits for an answer. */
export const isGivenUp = (buffer: SharedArrayBuffer) =>
	Atomics.load(new Int32Array(buffer, 0, 1), 0) === GIVEN_UP;

/** For the worker. An answer that is larger than the memory goes in parts. */
export function send(buffer: SharedArrayBuffer, answer: Answer): void {
	let kind = JSON_TEXT;
	let bytes: Uint8Array;
	if ("error" in answer) {
		kind = FAILURE;
		bytes = new TextEncoder().encode(JSON.stringify(answer.error));
	} else if (answer.value instanceof Uint8Array) {
		kind = BYTES;
		bytes = answer.value;
	} else {
		bytes = new TextEncoder().encode(JSON.stringify(answer.value ?? null));
	}
	const state = new Int32Array(buffer, 0, 2);
	const part = new Uint8Array(buffer, 8);
	for (let start = 0; ; ) {
		// Each part says what it is, though the first would do.
		part[0] = kind;
		const piece = bytes.subarray(start, start + SIZE - 1);
		part.set(piece, 1);
		start += piece.length;
		state[1] = piece.length;
		const isLast = start === bytes.length;
		if (Atomics.compareExchange(state, 0, WORKING, isLast ? LAST : MORE) !== WORKING) return;
		if (isLast) return;
		Atomics.wait(state, 0, MORE);
	}
}

/** For the page. A browser's main thread may not sleep, so this keeps looking. */
export function receive(buffer: SharedArrayBuffer, seconds: number): Answer {
	const state = new Int32Array(buffer, 0, 2);
	const part = new Uint8Array(buffer, 8);
	const parts: Uint8Array<ArrayBuffer>[] = [];
	let end = performance.now() + seconds * 1000;
	for (let spins = 1; ; spins++) {
		const now = Atomics.load(state, 0);
		if (now === WORKING) {
			// The clock is slower than the look.
			if (spins % 4096 === 0 && performance.now() > end) {
				if (Atomics.compareExchange(state, 0, WORKING, GIVEN_UP) === WORKING) {
					throw new Error(
						`SQLite did not answer for ${seconds} seconds. Use the async functions for long queries`,
					);
				}
			}
			continue;
		}
		parts.push(part.slice(1, 1 + (state[1] as number)) as Uint8Array<ArrayBuffer>);
		if (now === LAST) break;
		end = performance.now() + seconds * 1000;
		Atomics.store(state, 0, WORKING);
		Atomics.notify(state, 0);
	}
	const bytes = new Uint8Array(parts.reduce((size, { length }) => size + length, 0));
	let at = 0;
	for (const piece of parts) {
		bytes.set(piece, at);
		at += piece.length;
	}
	if (part[0] === BYTES) return { value: bytes };
	const value = JSON.parse(new TextDecoder().decode(bytes));
	return part[0] === FAILURE ? { error: value } : { value };
}
