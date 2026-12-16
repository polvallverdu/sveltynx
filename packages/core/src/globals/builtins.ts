/**
 * Methods of JavaScript's own objects that came after 2021, which Lynx's engine stops short of.
 * Packages use them without a second thought, so they are always there.
 */
type AnyFunction = (this: never, ...args: never[]) => unknown;

function add(target: object | undefined, methods: Record<string, AnyFunction>): void {
	if (!target) return;
	for (const [name, value] of Object.entries(methods)) {
		if (name in target) continue;
		Object.defineProperty(target, name, { value, configurable: true, writable: true });
	}
}

function at<T>(this: ArrayLike<T>, index: number): T | undefined {
	const at = Math.trunc(index) || 0;
	return this[at < 0 ? this.length + at : at];
}

function group<T, Key>(items: Iterable<T>, keyOf: (item: T, index: number) => Key): Map<Key, T[]> {
	const groups = new Map<Key, T[]>();
	let index = 0;
	for (const item of items) {
		const key = keyOf(item, index++);
		const found = groups.get(key);
		if (found) found.push(item);
		else groups.set(key, [item]);
	}
	return groups;
}

export function addBuiltins(scope: typeof globalThis = globalThis): void {
	add(scope.Array.prototype, {
		at,
		findLastIndex(
			this: unknown[],
			test: (item: unknown, index: number, all: unknown[]) => unknown,
		) {
			for (let index = this.length - 1; index >= 0; index--) {
				if (test(this[index], index, this)) return index;
			}
			return -1;
		},
		findLast(this: unknown[], test: (item: unknown, index: number, all: unknown[]) => unknown) {
			for (let index = this.length - 1; index >= 0; index--) {
				if (test(this[index], index, this)) return this[index];
			}
			return undefined;
		},
		toSorted(this: unknown[], compare?: (a: unknown, b: unknown) => number) {
			return [...this].sort(compare);
		},
		toReversed(this: unknown[]) {
			return [...this].reverse();
		},
		toSpliced(this: unknown[], ...change: [number, number, ...unknown[]]) {
			const copy = [...this];
			copy.splice(...change);
			return copy;
		},
		with(this: unknown[], index: number, value: unknown) {
			const copy = [...this];
			const at = index < 0 ? copy.length + index : index;
			if (at < 0 || at >= copy.length) throw new RangeError(`Invalid index : ${index}`);
			copy[at] = value;
			return copy;
		},
	});
	add(scope.Object.getPrototypeOf(scope.Uint8Array.prototype), { at });
	add(scope.String.prototype, {
		at(this: string, index: number) {
			return at.call(String(this), index);
		},
		replaceAll(this: string, pattern: string | RegExp, replacement: string | (() => string)) {
			if (typeof pattern === "object") {
				if (!pattern.global) throw new TypeError("replaceAll must be called with a global RegExp");
				return this.replace(pattern, replacement as string);
			}
			const escaped = String(pattern).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			return this.replace(new RegExp(escaped, "g"), replacement as string);
		},
		/** What people type is composed already. Taking letters apart needs tables Lynx does not have. */
		normalize(this: string, form = "NFC") {
			if (form === "NFC" || form === "NFKC") return String(this);
			throw new RangeError(`normalize("${form}") does not work on the phone`);
		},
	});
	add(scope.Object, {
		hasOwn: (target: object, key: PropertyKey) =>
			Object.getOwnPropertyDescriptor(target, key) !== undefined,
		groupBy(items: Iterable<unknown>, keyOf: (item: unknown, index: number) => PropertyKey) {
			return Object.assign(Object.create(null), Object.fromEntries(group(items, keyOf)));
		},
	});
	add(scope.Map, { groupBy: group });
	add(scope.Promise, {
		withResolvers() {
			let resolve: unknown;
			let reject: unknown;
			const promise = new Promise((yes, no) => {
				resolve = yes;
				reject = no;
			});
			return { promise, resolve, reject };
		},
	});
	add(scope.Set.prototype, {
		union(this: Set<unknown>, other: Set<unknown>) {
			return new Set([...this, ...other.keys()]);
		},
		intersection(this: Set<unknown>, other: Set<unknown>) {
			return new Set([...this].filter((item) => other.has(item)));
		},
		difference(this: Set<unknown>, other: Set<unknown>) {
			return new Set([...this].filter((item) => !other.has(item)));
		},
	});
}
