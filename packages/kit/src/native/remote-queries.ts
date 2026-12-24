/** The queries of SvelteKit's remote functions, and which of them a screen shows. */
import { tick } from "svelte";
import { whileShown } from "./while-shown.svelte.js";

export interface Query extends PromiseLike<unknown> {
	refresh(): Promise<void>;
	reset(): void;
	start(): void;
}
interface Entry {
	resource: Query;
}

/** How many places on the screens read each query. */
const shown = new Map<Entry, number>();

function read(entry: Entry): void {
	whileShown(() => {
		shown.set(entry, (shown.get(entry) ?? 0) + 1);
		return () => {
			shown.set(entry, (shown.get(entry) ?? 1) - 1);
			// What draws itself again reads it again a moment later.
			void tick().then(() => {
				if (shown.get(entry) !== 0) return;
				shown.delete(entry);
				// Its screen is gone, so the next one that shows it asks for it again.
				entry.resource.reset();
			});
		};
	});
}

/**
 * By the function, and then its argument. SvelteKit takes a query out when the engine has cleared
 * what held it: Android's does that at once, and the one of iOS much later or never. So this does
 * not say what is on a screen.
 */
class Queries extends Map<string, Map<string, Entry>> {
	override set(id: string, entries: Map<string, Entry>): this {
		entries.get = (payload) => {
			const entry = Map.prototype.get.call(entries, payload) as Entry | undefined;
			if (entry) read(entry);
			return entry;
		};
		return super.set(id, entries);
	}
}
export const query_map = new Queries();

const all = () => [...query_map.values()].flatMap((entries) => [...entries.values()]);

/** Asks for what the screens show again. What it returns waits for the answers. */
export function refreshQueries(): () => Promise<void> {
	for (const entry of all()) {
		if (shown.has(entry)) void entry.resource.refresh();
		else entry.resource.reset();
	}
	// Those of a screen that closed meanwhile are gone. One that fails says so where it is shown.
	const ready = ({ resource }: Entry) => resource.then(undefined, () => {});
	return async () => void (await Promise.all([...shown.keys()].map(ready)));
}

/** Makes them forget their answers. What it returns asks for those that a screen still shows. */
export function resetQueries(): () => void {
	const open = new Set(all());
	for (const { resource } of open) resource.reset();
	return () => {
		for (const entry of shown.keys()) if (open.has(entry)) entry.resource.start();
	};
}
