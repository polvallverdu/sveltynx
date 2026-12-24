import { later } from "./checks.ts";

/** What the pages in routes/async wait for, and what the one that opened them wants to know. */
export const opened = { slow: 0 };

export async function answer<Value>(value: Value, after = 300): Promise<Value> {
	await later(after);
	return value;
}
