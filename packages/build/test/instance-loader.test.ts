import { expect, test } from "bun:test";
import vm from "node:vm";
import instanceLoader from "../src/instance-loader.js";

const load = (source: string) => {
	let output = "";
	const callback = (_: unknown, code = "") => {
		output = code;
	};
	instanceLoader.call({ callback }, source);
	return output;
};
/** A scope like the phone's, which has none of the classes. */
const run = (source: string, scope: object = {}) =>
	vm.runInNewContext(load(source), { body: "text", ...scope });

test("a body is not an instance of what the phone does not have", () => {
	for (const name of ["ReadableStream", "Blob", "File", "globalThis.Blob"]) {
		const source = `body instanceof ${name}`;
		expect(() => vm.runInNewContext(source, { body: "text" })).toThrow();
		expect(run(source)).toBe(false);
	}
	expect(run("!(body instanceof Blob || body instanceof File) && [].concat(body)[0]")).toBe("text");
});

test("the classes still do not exist for code that asks", () => {
	const source = 'typeof Blob !== "undefined" && body instanceof Blob';
	expect(run(source)).toBe(false);
	expect(run("typeof Blob + typeof globalThis.ReadableStream")).toBe("undefinedundefined");
	expect(() => run("body instanceof Blob; new Blob([])")).toThrow("Blob is not defined");
});

test("a class that is there is the one that counts", () => {
	class Blob {}
	expect(run("body instanceof Blob", { Blob, body: new Blob() })).toBe(true);
	expect(run("class File {} new File() instanceof File")).toBe(true);
	expect(run("(function () { const { File } = globalThis; return body instanceof File; })()")).toBe(
		false,
	);
});

test("only the test itself is written in another way", () => {
	for (const source of [
		'const text = "x instanceof Blob"; // y instanceof File',
		"x instanceof FileList || x instanceof own.Blob || x instanceof Blob.Part;",
		"const same = 1;",
		"x instanceof Blob is no code",
	]) {
		expect(load(source)).toBe(source);
	}
	expect(load("a\n\tinstanceof File;\nb;").split("\n")).toHaveLength(3);
	expect(load("with (x) { y instanceof Blob; }")).toContain("typeof Blob");
});
