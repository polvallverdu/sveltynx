import { expect, test } from "bun:test";
import localeLoader, { INSTALL, INSTALL_NORMALIZE } from "../src/locale-loader.js";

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

test("adds the normalize of the phone to the files that name a form", () => {
	for (const source of [
		"const plain = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');",
		'const form = "NFKC"; names.map((name) => name?.normalize(form));',
	]) {
		expect(load(source)).toBe(`${INSTALL_NORMALIZE}();${source}`);
	}
	for (const source of ["id.normalize();", "path.normalize(file);", 'const form = "NFD";']) {
		expect(load(source)).toBe(source);
	}
});
