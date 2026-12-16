import { expect, test } from "bun:test";
import vm from "node:vm";

/** The file itself runs among the missing methods, so none of them can lean on Bun's own. */
const source = new Bun.Transpiler({ loader: "ts" })
	.transformSync(await Bun.file(new URL("../src/globals/builtins.ts", import.meta.url)).text())
	.replaceAll("export ", "");

const SAMPLES: [owner: string, name: string, ...calls: string[]][] = [
	["Array.prototype", "at", "[1, 2].at(-1)", "[1, 2].at(5)", "[1].at(0)"],
	["Array.prototype", "findLast", "[1, 2, 3].findLast((n) => n < 3)"],
	["Array.prototype", "findLastIndex", "[1, 2, 3].findLastIndex((n) => n > 9)"],
	["Array.prototype", "toSorted", "[10, 9, 1].toSorted()", "[3, 1].toSorted((a, b) => a - b)"],
	["Array.prototype", "toReversed", "[1, 2].toReversed()"],
	["Array.prototype", "toSpliced", "[1, 2, 3].toSpliced(1, 1, 9, 8)"],
	["Array.prototype", "with", "[1, 2].with(-1, 5)"],
	["String.prototype", "at", "'abc'.at(-1)"],
	[
		"String.prototype",
		"replaceAll",
		"'a.b.c'.replaceAll('.', '-')",
		"'aba'.replaceAll(/a/g, '$&$&')",
		"'aa'.replaceAll('a', () => '$1')",
	],
	["Object", "hasOwn", "Object.hasOwn({ a: 1 }, 'a')", "Object.hasOwn({}, 'toString')"],
	["Object", "groupBy", "Object.groupBy([1, 2, 3], (n) => (n % 2 ? 'odd' : 'even'))"],
	["Map", "groupBy", "[...Map.groupBy([1, 2, 3], (n) => n % 2)]"],
	["Set.prototype", "union", "[...new Set([1]).union(new Set([2]))]"],
	["Set.prototype", "intersection", "[...new Set([1, 2]).intersection(new Set([2]))]"],
	["Set.prototype", "difference", "[...new Set([1, 2]).difference(new Set([2]))]"],
];

test("the added methods do what the engine's own do", () => {
	const realm = vm.createContext({});
	const run = () =>
		SAMPLES.map(([, , ...calls]) =>
			calls.map((call) => `${call} = ${vm.runInContext(`JSON.stringify(${call})`, realm)}`),
		);
	const expected = run();
	for (const [owner, name] of SAMPLES) vm.runInContext(`delete ${owner}.${name}`, realm);
	expect(run).toThrow();
	vm.runInContext(`${source}\naddBuiltins(globalThis)`, realm);
	expect(run()).toEqual(expected);
});
