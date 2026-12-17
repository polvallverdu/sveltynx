import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkStore, createKey, findKey, oldLibraries, problems } from "../src/android-store.js";
import type { ResolvedConfig } from "../src/config.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-store-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const config = { id: "dev.cafe.app", build: 3, server: "https://cafe.dev" } as ResolvedConfig;

test("finds what a store would refuse", () => {
	expect(problems(config)).toEqual([]);
	expect(problems({ ...config, server: "" })).toEqual([]);
	expect(problems({ ...config, id: "com.example.app" })[0]).toContain("com.example");
	expect(problems({ ...config, build: 1.5 })[0]).toContain("whole number");
	expect(problems({ ...config, server: "http://cafe.dev" })[0]).toContain("https");
	expect(problems({ ...config, server: "https://localhost:3000" })[0]).toContain("https");
});

test("finds the key of the project, and one from the environment first", () => {
	expect(findKey(root, {})).toBeUndefined();
	expect(() => checkStore(root, config)).toThrow("sveltynx key");
	fs.mkdirSync(path.join(root, "credentials"));
	fs.writeFileSync(
		path.join(root, "credentials/android.json"),
		JSON.stringify({ keystore: "a.keystore", alias: "upload", password: "secret" }),
	);
	expect(findKey(root, {})).toEqual({
		file: path.join(root, "credentials/a.keystore"),
		alias: "upload",
		password: "secret",
		keyPassword: "secret",
	});
	const env = { SVELTYNX_KEYSTORE: "/b.keystore", SVELTYNX_KEYSTORE_PASSWORD: "other" };
	expect(() => findKey(root, env)).toThrow("SVELTYNX_KEY_ALIAS");
	expect(findKey(root, { ...env, SVELTYNX_KEY_ALIAS: "mine" })).toEqual({
		file: path.resolve("/b.keystore"),
		alias: "mine",
		password: "other",
		keyPassword: "other",
	});
});

test("never replaces a key", () => {
	expect(() => createKey(root, config)).toThrow("nothing was changed");
});

/** An app with one file in it, not packed. */
function appWith(name: string, content: Buffer): Buffer {
	const local = Buffer.alloc(30);
	local.write("PK\x03\x04", "latin1");
	local.writeUInt16LE(name.length, 26);
	const entry = Buffer.alloc(46);
	entry.write("PK\x01\x02", "latin1");
	entry.writeUInt16LE(name.length, 28);
	const end = Buffer.alloc(22);
	end.write("PK\x05\x06", "latin1");
	end.writeUInt16LE(1, 10);
	end.writeUInt32LE(30 + name.length + content.length, 16);
	return Buffer.concat([local, Buffer.from(name), content, entry, Buffer.from(name), end]);
}

function library(page: number): Buffer {
	const elf = Buffer.alloc(64 + 56);
	elf.writeBigUInt64LE(64n, 32);
	elf.writeUInt16LE(56, 54);
	elf.writeUInt16LE(1, 56);
	elf.writeUInt32LE(1, 64);
	elf.writeBigUInt64LE(BigInt(page), 64 + 48);
	return elf;
}

test("finds libraries that do not fit memory pages of 16 KB", () => {
	expect(oldLibraries(appWith("lib/arm64-v8a/libold.so", library(4096)))).toEqual([
		"lib/arm64-v8a/libold.so",
	]);
	expect(oldLibraries(appWith("lib/arm64-v8a/libnew.so", library(16384)))).toEqual([]);
	expect(oldLibraries(appWith("lib/armeabi-v7a/libold.so", library(4096)))).toEqual([]);
});
