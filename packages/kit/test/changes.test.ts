import { expect, test } from "bun:test";
import { listChange } from "../src/native/changes.js";

/** Applies a change the way the phone does. */
function apply(before: string[], after: string[]): string[] {
	const { removeAction, insertAction } = listChange(before, after);
	const result = before.filter((_, index) => !removeAction.includes(index));
	for (const { position, key } of insertAction) result.splice(position, 0, key);
	return result;
}

test("turns one list into another", () => {
	let seed = 7;
	const random = (below: number) => {
		seed = (seed * 48271) % 2147483647;
		return seed % below;
	};
	for (let round = 0; round < 500; round++) {
		const keys = Array.from({ length: 12 }, (_, index) => String(index));
		const pick = () => keys.filter(() => random(3) > 0).sort(() => random(3) - 1);
		const [before, after] = [pick(), pick()];
		expect(apply(before, after)).toEqual(after);
	}
});

test("moves only what moved", () => {
	expect(listChange(["a", "b", "c", "d"], ["d", "a", "b", "c"])).toEqual({
		removeAction: [3],
		insertAction: [{ position: 0, key: "d" }],
	});
	expect(listChange(["a", "b"], ["a", "b"])).toEqual({ removeAction: [], insertAction: [] });
	expect(() => listChange([], ["a", "a"])).toThrow("same key");
});
