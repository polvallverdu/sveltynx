import { call } from "../bridge.js";
import { startProps } from "../shell.js";

/** Read at once from memory, and written to the app's private storage behind it. */
const items = new Map<string, string>(
	Object.entries((startProps().storage as Record<string, string> | undefined) ?? {}),
);

export const localStorage = {
	get length(): number {
		return items.size;
	},
	key: (index: number): string | null => [...items.keys()][index] ?? null,
	getItem: (key: string): string | null => items.get(String(key)) ?? null,
	setItem(key: string, value: string): void {
		items.set(String(key), String(value));
		void call("phone", "setItem", String(key), String(value));
	},
	removeItem(key: string): void {
		items.delete(String(key));
		void call("phone", "removeItem", String(key));
	},
	clear(): void {
		for (const key of [...items.keys()]) this.removeItem(key);
	},
};
