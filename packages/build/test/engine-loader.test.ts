import { expect, test } from "bun:test";
import engineLoader from "../src/engine-loader.js";

const load = (source: string) => {
	let output = "";
	const callback = (_: unknown, code = "") => {
		output = code;
	};
	engineLoader.call({ callback }, source);
	return output;
};

test("writes what the engine cannot read in another way", () => {
	expect(load("const a = 10n, b = '1n';")).toBe(`const a = BigInt("10"), b = '1n';`);
	expect(load(String.raw`x = /[a\-\\-z]/u; y = /[a\-z]/;`)).toBe(
		String.raw`x = /[a\x2d\\-z]/u; y = /[a\-z]/;`,
	);
	expect(load("const same = 1;")).toBe("const same = 1;");
});
