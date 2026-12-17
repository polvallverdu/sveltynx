import { expect, test } from "bun:test";
import { posix } from "node:path";
import { join, toUri } from "../src/address.js";
import * as path from "../src/path.js";

const PATHS = [
	"",
	".",
	"..",
	"/",
	"//",
	"a",
	"a/",
	"/a",
	"/a/",
	"/a/b.txt",
	"a/b/../c",
	"/../a",
	"../a/..",
	"a//b/",
	"./a",
	"./",
	"/a/./b/..",
	".profile",
	"a.b/.c",
	"a.",
	"/a/b.tar.gz",
	"..",
	"a/..",
	"../..",
	"/a/..b",
	"/a b/ñ?.x",
];

test("paths are cut as in Node", () => {
	for (const one of PATHS) {
		expect([one, path.normalize(one)]).toEqual([one, posix.normalize(one)]);
		expect([one, path.dirname(one)]).toEqual([one, posix.dirname(one)]);
		expect([one, path.basename(one)]).toEqual([one, posix.basename(one)]);
		expect([one, path.basename(one, ".txt")]).toEqual([one, posix.basename(one, ".txt")]);
		expect([one, path.extname(one)]).toEqual([one, posix.extname(one)]);
		expect([one, path.parse(one)]).toEqual([one, posix.parse(one)]);
		for (const other of PATHS) {
			expect([one, other, path.join(one, other)]).toEqual([one, other, posix.join(one, other)]);
		}
	}
	for (const from of ["/a/b", "/", "/a/b/c", "/x"]) {
		for (const to of ["/a/b", "/", "/a/d", "/a/b/c/d"]) {
			expect(path.relative(from, to)).toBe(posix.relative(from, to));
		}
	}
});

test("names are text, and addresses are not", () => {
	expect(join("file:///data/a%20b/", "50% ñ?#.txt")).toBe(
		"file:///data/a%20b/50%25%20%C3%B1%3F%23.txt",
	);
	expect(join("file:///data/a", "..", "b/")).toBe("file:///data/b/");
	expect(join("file:///data/", { uri: "c" })).toBe("file:///data/c");
	expect(toUri("/data/50% ?.txt")).toBe("file:///data/50%25%20%3F.txt");
	expect(toUri("content://a/b%2Fc")).toBe("content://a/b%2Fc");
	expect(() => toUri("a.txt")).toThrow("file:///");
});
