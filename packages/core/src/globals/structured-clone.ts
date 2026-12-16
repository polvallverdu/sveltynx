/** Copies data: objects, arrays, dates, maps, sets and bytes, with loops. */
export function structuredClone<T>(value: T): T {
	const seen = new Map<object, unknown>();
	const copy = (item: unknown): unknown => {
		if (typeof item === "function" || typeof item === "symbol") {
			throw new TypeError(`A ${typeof item} cannot be cloned`);
		}
		if (item === null || typeof item !== "object") return item;
		if (seen.has(item)) return seen.get(item);
		const keep = <U>(made: U): U => {
			seen.set(item, made);
			return made;
		};
		if (Array.isArray(item)) {
			const list: unknown[] = keep([]);
			for (const entry of item) list.push(copy(entry));
			return list;
		}
		if (item instanceof Date) return keep(new Date(item));
		if (item instanceof RegExp) return keep(new RegExp(item));
		if (item instanceof Map) {
			const map = keep(new Map());
			for (const [key, entry] of item) map.set(copy(key), copy(entry));
			return map;
		}
		if (item instanceof Set) {
			const set = keep(new Set());
			for (const entry of item) set.add(copy(entry));
			return set;
		}
		if (item instanceof ArrayBuffer) return keep(item.slice(0));
		if (item instanceof Uint8Array) return keep(item.slice());
		if (item instanceof Error)
			return keep(Object.assign(new Error(item.message), { name: item.name }));
		const object: Record<string, unknown> = keep({});
		for (const [key, entry] of Object.entries(item)) object[key] = copy(entry);
		return object;
	};
	return copy(value) as T;
}
