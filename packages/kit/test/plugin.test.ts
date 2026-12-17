import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { sveltynx } from "../src/index.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-plugin-"));
afterAll(() => fs.rmSync(root, { recursive: true }));

const write = (folder: string, about: object) => {
	fs.mkdirSync(path.join(root, folder), { recursive: true });
	fs.writeFileSync(path.join(root, folder, "package.json"), JSON.stringify(about));
};

test("gives Sveltynx's module to what asks for Expo's", () => {
	write("", {
		dependencies: { "@sveltynx/sqlite": "1", zero: "1", other: "1", missing: "1" },
		devDependencies: { "@sveltynx/cli": "1" },
	});
	write("node_modules/@sveltynx/sqlite", { sveltynx: { android: "android" } });
	write("node_modules/@sveltynx/cli", {});
	write("node_modules/zero", { peerDependencies: { "expo-sqlite": "*" } });
	write("node_modules/other", { peerDependencies: { "expo-haptics": "*" } });

	const { resolve, ssr } = sveltynx().config({ root });
	expect(ssr.noExternal).toEqual(["@sveltynx/kit", "zero"]);
	expect(resolve.dedupe).toEqual(["@sveltynx/sqlite"]);
	const [alias] = resolve.alias;
	const change = (name: string) => name.replace(alias?.find as RegExp, alias?.replacement ?? "");
	expect(resolve.alias.length).toBe(1);
	expect(change("expo-sqlite")).toBe("@sveltynx/sqlite");
	expect(change("expo-sqlite/kv-store")).toBe("@sveltynx/sqlite/kv-store");
	expect(change("expo-sqlite-other")).toBe("expo-sqlite-other");
});

test("works without a package.json", () => {
	expect(sveltynx().config({ root: path.join(root, "nothing") }).resolve.alias).toEqual([]);
});
