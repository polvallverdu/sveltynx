import { expect, test } from "bun:test";
import localeLoader, { INSTALL } from "../src/locale-loader.js";

const load = (source: string) => {
	let output = "";
	const callback = (_: unknown, code = "") => {
		output = code;
	};
	localeLoader.call({ callback }, source);
	return output;
};

test("adds the methods that use Intl to the files that have one", () => {
	for (const source of [
		'price.toLocaleString("de");',
		"date?.toLocaleDateString();",
		"names.sort((a, b) => a.localeCompare(b));",
	]) {
		expect(load(source)).toBe(`${INSTALL}();${source}`);
	}
	for (const source of ["price.toString();", "const localeCompare = 1;"]) {
		expect(load(source)).toBe(source);
	}
});
