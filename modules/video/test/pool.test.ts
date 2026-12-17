import { describe, expect, test } from "bun:test";
import { makePool } from "../src/pool.ts";
import type { VideoPlayer, VideoSource } from "../src/types.ts";

/** A player that only remembers what was done to it. */
function fake(source: VideoSource) {
	const done: string[] = [`made ${source}`];
	const player = {
		done,
		pause: () => done.push("pause"),
		replace: (next: VideoSource) => done.push(`replace ${next}`),
		release: () => done.push("release"),
	};
	return player as unknown as VideoPlayer & { done: string[] };
}

describe("createVideoPool", () => {
	test("50 rows that come and go never have more than 3 players", () => {
		const pool = makePool(3, fake);
		const shown = new Map<number, ReturnType<typeof pool.claim>>();
		// Four rows are in sight at a time as the list scrolls.
		for (let row = 0; row < 50; row++) {
			shown.set(row, pool.claim(`film ${row}`));
			shown.get(row - 4)?.release();
			shown.delete(row - 4);
			expect(pool.playerCount).toBeLessThanOrEqual(3);
		}
		expect(pool.playerCount).toBe(3);
		const holding = [...shown.values()].filter((claim) => claim.player);
		expect(holding.length).toBe(3);
	});

	test("the row that had its player longest gives it up", () => {
		const pool = makePool(2, fake);
		const a = pool.claim("a");
		const b = pool.claim("b");
		const player = a.player;
		const c = pool.claim("c");
		expect([a.player, b.player !== null, c.player]).toEqual([null, true, player]);
		expect((player as unknown as { done: string[] }).done).toEqual([
			"made a",
			"pause",
			"replace c",
		]);
	});

	test("a free player with the same film is taken first, without loading it again", () => {
		const pool = makePool(2, fake);
		const a = pool.claim("a");
		const b = pool.claim("b");
		const player = a.player;
		a.release();
		b.release();
		const again = pool.claim("a");
		expect(again.player).toBe(player);
		expect((player as unknown as { done: string[] }).done).toEqual(["made a", "pause"]);
	});

	test("release ends all players", () => {
		const pool = makePool(2, fake);
		const a = pool.claim("a");
		const player = a.player as unknown as { done: string[] };
		pool.release();
		expect([a.player, player.done.at(-1)]).toEqual([null, "release"]);
		expect(() => pool.claim("b")).toThrow(/released/);
	});
});
