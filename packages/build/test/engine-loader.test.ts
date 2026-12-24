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

test("names the globals that a package takes out of globalThis", () => {
	expect(load("const { crypto, b: c = 1 } = globalThis;")).toBe(
		"const { crypto, b: c = 1 } = { crypto: globalThis.crypto, b: globalThis.b };",
	);
	expect(load("const { a, ...rest } = globalThis;")).toBe("const { a, ...rest } = globalThis;");
	expect(load("const { [a]: b } = globalThis;")).toBe("const { [a]: b } = globalThis;");
});

test("adds the globals that a package looks up by name", () => {
	const added = (name: string) =>
		`Object.defineProperty(globalThis, "${name}", { value: globalThis.${name}, configurable: true, writable: true });`;
	for (const source of [
		'const a = getBrowserGlobal("WebSocket");',
		'Reflect.get(globalThis, "WebSocket");',
		'if ("WebSocket" in globalThis) b();',
		'globalThis["WebSocket"];',
	]) {
		expect(load(source)).toBe(added("WebSocket") + source);
	}
	for (const source of [
		'on("fetch", listener);',
		'require("crypto");',
		'getGlobal("document");',
		'"URL" in options;',
		'getGlobal("toString");',
		'Object.defineProperty(globalThis, "crypto", { value: crypto });',
		'Reflect.set(globalThis, "crypto", crypto);',
	]) {
		expect(load(source)).toBe(source);
	}
});
