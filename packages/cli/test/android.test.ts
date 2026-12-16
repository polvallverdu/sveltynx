import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { syncAndroid } from "../src/android.js";
import { readConfig } from "../src/config.js";

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-cli-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
const configure = (config: string) => {
	const folder = fs.mkdtempSync(path.join(root, "app-"));
	fs.writeFileSync(path.join(folder, "sveltynx.config.js"), `export default ${config}`);
	return folder;
};
const read = (folder: string, file: string) =>
	fs.readFileSync(path.join(folder, ".sveltynx/android", file), "utf8");

test("hands the config to the Android project", async () => {
	const folder = configure(
		`{ name: "Ana's café", id: "com.example.cafe", server: "https://cafe.example/", splash: { darkBackground: "#101010" } }`,
	);
	syncAndroid(folder, await readConfig(folder));
	const properties = read(folder, "app.properties");
	expect(properties).toContain("name=Ana's caf\\u00e9\n");
	expect(properties).toContain("server=https://cafe.example\n");
	expect(properties).toContain("host=cafe.example\n");
	expect(read(folder, "res/values/sveltynx_name.xml")).toContain("Ana&#39;s café");
	expect(read(folder, "res/values-night/sveltynx.xml")).toContain("#101010");
});

test("says what is wrong with a config", async () => {
	expect(readConfig(configure(`{ name: "A", id: "cafe" }`))).rejects.toThrow("is not an app id");
	expect(readConfig(configure(`{ name: "A", id: "a.b", icon: "x.png" }`))).rejects.toThrow("x.png");
	expect(readConfig(configure(`{ name: "A", id: "a.b", iconBackground: "red" }`))).rejects.toThrow(
		"iconBackground",
	);
});
