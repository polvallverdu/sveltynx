import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { remoteFiles, sveltynx } from "../src/index.js";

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

test("gives the package's controls the colors of the app", () => {
	const app = path.join(root, "themed");
	const find = () => {
		const [alias] = sveltynx().config({ root: app }).resolve.alias;
		return alias && "@sveltynx/kit/theme".replace(alias.find, alias.replacement);
	};
	expect(find()).toBeUndefined();
	fs.mkdirSync(path.join(app, "src"), { recursive: true });
	fs.writeFileSync(path.join(app, "src/theme.json"), "{}");
	expect(find()).toBe(path.join(app, "src/theme.json"));
});

test("puts the phone's bundle on the website", async () => {
	const folder = path.join(root, "update");
	fs.mkdirSync(path.join(folder, "files"), { recursive: true });
	fs.writeFileSync(path.join(folder, "android-1.json"), "{}");
	fs.writeFileSync(path.join(folder, "files/abc"), "bundle");
	const build = async (name: string) => {
		const files: Record<string, string> = {};
		await sveltynx().generateBundle.call({
			environment: { name },
			emitFile: ({ fileName, source }) => {
				files[fileName] = String(source);
			},
		});
		return files;
	};
	expect(await build("client")).toEqual({});
	process.env.SVELTYNX_UPDATE = folder;
	expect(await build("ssr")).toEqual({});
	expect(await build("client")).toEqual({
		"_app/sveltynx/android-1.json": "{}",
		"_app/sveltynx/files/abc": "bundle",
	});
	delete process.env.SVELTYNX_UPDATE;
});

test("works without a package.json", () => {
	expect(sveltynx().config({ root: path.join(root, "nothing") }).resolve.alias).toEqual([]);
});

test("changes the components of a package too, which Vite serves with a version", () => {
	expect(sveltynx().config({ root }).optimizeDeps.exclude).toContain("@sveltynx/kit");
	const { filter, handler } = sveltynx().transform;
	const file = "/app/node_modules/@sveltynx/kit/dist/drawn/Header.svelte";
	for (const id of [file, `${file}?v=e0956d61`]) {
		expect(filter.id.test(id)).toBe(true);
		const result = handler("<view />", id);
		expect(result?.code).toContain("<x-view />");
		expect(result?.map.sources).toEqual([file]);
	}
	// Those are parts of a component that Svelte compiled, or its text.
	for (const query of ["?svelte&type=style&lang.css", "?raw", "?v=e0956d61&raw"])
		expect(filter.id.test(file + query)).toBe(false);
});

test("finds the files of remote functions", () => {
	const app = path.join(root, "remote");
	for (const file of ["lib/a.remote.ts", "routes/x/remote.js", "lib/remote/b.ts", "lib/c.ts"]) {
		fs.mkdirSync(path.dirname(path.join(app, "src", file)), { recursive: true });
		fs.writeFileSync(path.join(app, "src", file), "");
	}
	expect(remoteFiles(app).sort()).toEqual(["/src/lib/a.remote.ts", "/src/routes/x/remote.js"]);
	expect(remoteFiles(path.join(root, "nothing"))).toEqual([]);
});
