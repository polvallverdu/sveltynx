import { expect, test } from "bun:test";
import path from "node:path";
import { chooseOptions, readAppOptions } from "../src/app-options.js";

test("takes what means the same on the phone, and names the rest", () => {
	const runes = ({ filename }: { filename: string }) => !filename.includes("node_modules");
	const options = chooseOptions({
		compilerOptions: {
			experimental: { async: true },
			runes: runes as never,
			preserveWhitespace: true,
			cssHash: () => "x",
			generate: "server",
		},
		experimental: { remoteFunctions: true },
		preprocess: [{ name: "sveltekit:warnings" }, { name: "scss" }],
		appDir: "_mine",
	});
	expect(options.component).toEqual({
		experimental: { async: true },
		runes: runes as never,
		preserveWhitespace: true,
	});
	// `compileModule` has fewer options.
	expect(options.module).toEqual({ experimental: { async: true } });
	expect([options.remoteFunctions, options.appDir]).toEqual([true, "_mine"]);
	expect(options.ignored).toEqual([
		"compilerOptions.cssHash",
		"compilerOptions.generate",
		"preprocess",
	]);
});

test("an app that chooses nothing gets what it had", () => {
	const options = chooseOptions({
		preprocess: { name: "sveltekit:warnings" },
		extensions: [".svelte"],
	});
	expect(options).toEqual({
		component: {},
		module: {},
		remoteFunctions: false,
		appDir: "_app",
		ignored: [],
	});
});

test("reads the options from the app's own Vite config", async () => {
	const example = (name: string) => path.resolve(import.meta.dir, "../../../examples", name);
	const native = await readAppOptions(example("native"), false);
	expect(native.component).toEqual({ experimental: { async: true } });
	expect(native.remoteFunctions).toBe(true);
	expect((await readAppOptions(example("home-screen"), true)).component).toEqual({});
});
