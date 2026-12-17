import { expect, test } from "bun:test";

/** A stand-in for the shared objects of `Modules.kt`: a Counter class, behind the bridge of `module.ts`. */
const counts = new Map<number, number>();
const observed = new Set<string>();
const calls: unknown[][] = [];
let last = 0;
let deliver: ((batch: unknown[]) => void) | undefined;
const give = (id: number) => ({ value: { $object: id, $class: "Echo.Counter" }, bytes: true });
const make = (count: number) => {
	counts.set(++last, count);
	return last;
};
const idOf = (value: unknown) => (value as { $object: number }).$object;
Object.assign(globalThis, {
	lynx: {
		module: () => ({
			invoke(way: string, ...args: unknown[]) {
				calls.push([way, ...args]);
				const [id, member, values] = args as [number, string, unknown[]];
				switch (way) {
					case "wait":
						deliver = args[0] as typeof deliver;
						return;
					case "has":
						return true;
					case "describe":
						if (args[1] !== "Counter")
							return { error: { code: "ERR_CLASS_MISSING", message: "No" } };
						return {
							value: {
								functions: ["add", "self", "addFrom"],
								asyncFunctions: ["later"],
								getters: ["count", "name"],
								setters: ["count"],
							},
						};
					case "create":
						return give(make((values[0] as number) ?? 0));
					case "call":
						return give(make(5));
					case "callObject": {
						const count = counts.get(id);
						if (count === undefined)
							return { error: { code: "ERR_OBJECT_RELEASED", message: "Gone" } };
						if (member === "self") return give(id);
						const by =
							member === "addFrom" ? (counts.get(idOf(values[0])) ?? 0) : (values[0] as number);
						counts.set(id, count + by);
						return { value: count + by };
					}
					case "startObject":
						(args[3] as (answer: unknown) => void)({
							value: (counts.get(id) ?? 0) + (values[0] as number),
						});
						return;
					case "get":
						return { value: member === "name" ? "counter" : counts.get(id) };
					case "set":
						if (member !== "count") return { error: { code: "ERR_READ_ONLY", message: "No" } };
						counts.set(id, values[0] as number);
						return { value: null };
					case "observeObject":
						if (args[2]) observed.add(`${id}.${member}`);
						else observed.delete(`${id}.${member}`);
						return { value: null };
					case "release":
						counts.delete(id);
						return;
					case "objectCount":
						return counts.size;
				}
			},
		}),
	},
});
const { NativeError, SharedObject, nativeModule, sharedObjectCount } = await import(
	"../src/module.js"
);

interface Members {
	count: number;
	readonly name: string;
	add(by: number): number;
	self(): Counter;
	addFrom(other: Counter): number;
	later(by: number): Promise<number>;
}
const echo = nativeModule("Echo");
const Counter = echo.class<Members, [start?: number]>("Counter");
type Counter = InstanceType<typeof Counter>;
const codeOf = (body: () => unknown) => {
	try {
		body();
	} catch (error) {
		return error instanceof NativeError ? error.code : String(error);
	}
};

test("a class asks native code what it has once, when the first object is made", () => {
	expect(calls.filter(([way]) => way === "describe")).toEqual([]);
	const counter = new Counter(2);
	new Counter(3).release();
	expect(calls.filter(([way]) => way === "describe")).toEqual([["describe", "Echo", "Counter"]]);
	expect([counter instanceof SharedObject, counter instanceof Counter, Counter.name]).toEqual([
		true,
		true,
		"Counter",
	]);
	expect(echo.class("Counter")).toBe(Counter);
	counter.release();
});

test("an object calls, reads and sets, and goes to native code as its number", async () => {
	const a = new Counter(1);
	const b = new Counter(10);
	const idB = last;
	expect([a.add(2), await a.later(4), a.count, a.name]).toEqual([3, 7, 3, "counter"]);
	a.count = 20;
	expect(a.count).toBe(20);
	expect(codeOf(() => Object.assign(a, { name: "x" }))).toBe("ERR_READ_ONLY");
	expect(a.addFrom(b)).toBe(30);
	expect(calls.at(-1)?.[3]).toEqual([{ $object: idB }]);
	a.release();
	b.release();
});

test("native code gives the same instance for an object while it lives", () => {
	const counter = new Counter();
	expect(counter.self()).toBe(counter);
	const made = echo.call<Counter>("make");
	expect([made instanceof Counter, made.count]).toEqual([true, 5]);
	counter.release();
	made.release();
});

test("events go to the object that tells them", () => {
	const a = new Counter();
	const idA = last;
	const b = new Counter();
	const idB = last;
	const heard: unknown[] = [];
	const first = a.addListener<number>("change", (count) => heard.push(["a", count]));
	b.addListener<number>("change", (count) => heard.push(["b", count]));
	b.addListener("change", () => heard.push("b again"));
	expect([...observed]).toEqual([`${idA}.change`, `${idB}.change`]);
	deliver?.([{ name: `@${idA}.change`, data: { value: 1 } }]);
	deliver?.([{ name: `@${idB}.change`, data: { value: 2 } }]);
	expect(heard).toEqual([["a", 1], ["b", 2], "b again"]);
	first.remove();
	expect(observed.has(`${idA}.change`)).toBe(false);
	b.release();
	deliver?.([{ name: `@${idB}.change`, data: { value: 3 } }]);
	expect(heard.length).toBe(3);
	a.release();
});

test("a released object throws, and native code lets it go once", () => {
	const counter = new Counter(1);
	const other = new Counter(1);
	const before = calls.filter(([way]) => way === "release").length;
	counter.release();
	counter.release();
	expect(calls.filter(([way]) => way === "release").length).toBe(before + 1);
	expect(codeOf(() => counter.add(1))).toBe("ERR_OBJECT_RELEASED");
	expect(codeOf(() => other.addFrom(counter))).toBe("ERR_OBJECT_RELEASED");
	expect(codeOf(() => counter.addListener("change", () => {}))).toBe("ERR_OBJECT_RELEASED");
	other.release();
	expect(sharedObjectCount()).toBe(0);
});

test("an object that nobody holds is released", async () => {
	(() => {
		for (let at = 0; at < 10; at++) new Counter(at);
	})();
	expect(sharedObjectCount()).toBe(10);
	for (let at = 0; at < 20 && sharedObjectCount() > 0; at++) {
		Bun.gc(true);
		await new Promise((resolve) => setTimeout(resolve, 10));
	}
	expect(sharedObjectCount()).toBe(0);
});

test("a class that native code does not have says so", () => {
	expect(codeOf(() => new (echo.class("Nope"))())).toBe("ERR_CLASS_MISSING");
	expect(codeOf(() => new (SharedObject as unknown as new () => object)())).toContain(
		"nativeModule",
	);
});
