import { expect, test } from "bun:test";
import { fromBase64, toBase64 } from "../src/bytes.js";

test("writes and reads base64 as everybody else", () => {
	for (const length of [0, 1, 2, 3, 4, 5, 255, 3071, 3072, 3073, 10_000]) {
		const bytes = Uint8Array.from({ length }, (_, at) => (at * 37) & 255);
		const text = toBase64(bytes);
		expect(text).toBe(Buffer.from(bytes).toString("base64"));
		expect(fromBase64(text)).toEqual(bytes);
	}
});
