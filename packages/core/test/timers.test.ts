import { expect, test } from "bun:test";
import { calmTimers } from "../src/globals/timers.js";

test("clearing no timer does nothing", () => {
	const cleared: unknown[] = [];
	const clear = (id: unknown) => {
		if (typeof id !== "number") throw new Error("param 0 should be Number");
		cleared.push(id);
	};
	const scope = { clearTimeout: clear as (id?: unknown) => void, clearInterval: clear };
	calmTimers(scope);
	scope.clearTimeout();
	scope.clearInterval(undefined);
	scope.clearInterval(null);
	scope.clearInterval(7);
	expect(cleared).toEqual([7]);
});
