import { afterAll, beforeEach, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { type Config, readConfig } from "../src/config.js";
import { prepareUpdate, runtimeVersion, writeUpdate } from "../src/updates.js";

const all = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-updates-"));
afterAll(() => fs.rmSync(all, { recursive: true }));

let root: string;
const write = (file: string, content: string) => {
	fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
	fs.writeFileSync(path.join(root, file), content);
};
// Each config needs an address of its own, as a module is only read once.
const config = (more: Partial<Config>) => {
	root = fs.mkdtempSync(path.join(all, "app-"));
	write(
		"sveltynx.config.js",
		`export default ${JSON.stringify({ name: "A", id: "com.example.a", ...more })}`,
	);
	write("package.json", JSON.stringify({ dependencies: { camera: "1" } }));
	write("android/app/build.gradle.kts", "one\ntwo\n");
	write("ios/App/App.swift", "app");
	write(
		"node_modules/camera/package.json",
		JSON.stringify({ name: "camera", sveltynx: { android: "android" } }),
	);
	write("node_modules/camera/android/Camera.kt", "camera");
	write(".sveltynx/bundle/main.lynx.bundle", "bundle");
	write(".sveltynx/bundle/static/image/a.png", "picture");
	return readConfig(root);
};
let app: Awaited<ReturnType<typeof readConfig>>;
beforeEach(async () => {
	app = await config({ updates: true });
});
const versions = () => [runtimeVersion(root, app, "android"), runtimeVersion(root, app, "ios")];

test("native code gives a runtime version, and only native code", () => {
	const before = versions();
	write("android/app/build/out.txt", "x");
	write("android/.gradle/cache", "x");
	write("android/local.properties", "x");
	write("ios/App.xcodeproj/xcuserdata/me", "x");
	write("node_modules/camera/README.md", "x");
	write("src/routes/+page.svelte", "x");
	write("android/app/build.gradle.kts", "one\r\ntwo\r\n");
	expect(versions()).toEqual(before);

	write("node_modules/camera/android/Camera.kt", "another");
	const [android, ios] = versions();
	expect(android).not.toBe(before[0]);
	expect(ios).toBe(before[1] as string);
	write("ios/App/App.swift", "another");
	expect(versions()[1]).not.toBe(before[1]);
});

test("a build has what the apps look for", () => {
	const folder = prepareUpdate(root, app) as string;
	const [android, ios] = versions();
	const read = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
	const update = read(path.join(folder, `android-${android}.json`));
	expect(read(path.join(folder, `ios-${ios}.json`))).toEqual(update);
	expect(Object.keys(update.files)).toEqual(["main.lynx.bundle", "static/image/a.png"]);
	const picture = path.join(folder, "files", update.files["static/image/a.png"]);
	expect(fs.readFileSync(picture, "utf8")).toBe("picture");
	// The app that is built from the same files knows that it has this one.
	expect(read(path.join(root, ".sveltynx/bundle/update.json"))).toEqual({
		...update,
		runtime: { android, ios },
	});
	// Built again without a change, it is the same one.
	prepareUpdate(root, app);
	expect(read(path.join(folder, `android-${android}.json`)).id).toBe(update.id);
});

test("there are none unless the app asks for them", async () => {
	prepareUpdate(root, app);
	expect(prepareUpdate(root, { ...app, updates: undefined })).toBeUndefined();
	expect(fs.existsSync(path.join(root, ".sveltynx/bundle/update.json"))).toBe(false);
	expect(fs.existsSync(path.join(root, ".sveltynx/update"))).toBe(false);
	expect((await config({})).updates).toBeUndefined();
	expect((await config({ updates: false })).updates).toBeUndefined();
});

test("a runtime version can be the app's own", async () => {
	app = await config({ updates: { runtimeVersion: "2.1" } });
	expect(versions()).toEqual(["2.1", "2.1"]);
	await expect(config({ updates: { runtimeVersion: "../a" } })).rejects.toThrow("runtimeVersion");
});

test("another website gets the same files, next to what it has", () => {
	const names = (folder: string) => fs.readdirSync(folder, { recursive: true }).sort();
	const own = names(prepareUpdate(root, app) as string);
	const out = path.join(root, "website/static/_app/sveltynx");
	write("website/static/_app/sveltynx/android-old.json", "{}");
	writeUpdate(root, app, out);
	expect(names(out)).toEqual([...own, "android-old.json"].sort());
});

test("sveltynx update says what it needs before it builds", async () => {
	const cli = new URL("../src/cli.ts", import.meta.url).pathname;
	const run = (...args: string[]) =>
		spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: "utf8" }).stderr;
	expect(run("update")).toContain("--out <folder>");
	expect(run("build", "--out", "x")).toContain('goes with "sveltynx update"');
	await config({});
	expect(run("update", "--out", "x")).toContain("updates: true");
	expect(fs.existsSync(path.join(root, "x"))).toBe(false);
});
