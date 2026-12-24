import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isRemote, replacement } from "../src/remote.js";
import remoteBrowserLoader from "../src/remote-browser-loader.js";
import remoteLoader, { readKinds, writeClient } from "../src/remote-loader.js";

const SERVER = `import { query, form as makeForm, command } from "$app/server";
import * as server from "$app/server";
import { SECRET } from "./secret.js";
export const getPosts = query(async () => SECRET);
export const getPost = query("unchecked", (id) => id), getLikes = query.batch(() => () => 1);
export const getClock = query.live(async function* () {});
const send = makeForm(() => {});
export { send, send as delete };
export const like = command(() => {});
export const about = server.prerender(() => "x");
const helper = () => 1;
`;

test("reads what a remote file exports from its code", () => {
	expect([...(readKinds(SERVER) ?? [])]).toEqual([
		["getPosts", "query"],
		["getPost", "query"],
		["getLikes", "query_batch"],
		["getClock", "query_live"],
		["send", "form"],
		["delete", "form"],
		["like", "command"],
		["about", "prerender"],
	]);
});

test("does not guess what a function is that another one made", () => {
	const start = `import { query } from "$app/server"; import { guarded } from "./guard.js";`;
	expect(readKinds(`${start} export const a = guarded(query, () => 1);`)).toBeUndefined();
	expect(readKinds(`${start} export * from "./other.remote.js";`)).toBeUndefined();
	expect(readKinds(`${start} export { a } from "./other.remote.js";`)).toBeUndefined();
	// Not SvelteKit's query.
	expect(readKinds(`const query = () => 1; export const a = query();`)).toBeUndefined();
});

test("writes only names and SvelteKit's client", () => {
	const code = writeClient(readKinds(SERVER) ?? new Map(), "abc", {
		kit: "/kit",
		live: "/live.js",
	});
	expect(code).toContain(`from "/kit/client/remote-functions/query/index.js"`);
	expect(code).toContain(`import { query_live } from "/live.js"`);
	expect(code).toContain(`query("abc/getPosts")`);
	expect(code).toContain("as delete");
	expect(code).not.toContain("SECRET");
	expect(code).not.toContain("secret");
});

const kit = path.join(
	path.dirname(Bun.resolveSync("@sveltejs/kit/package.json", import.meta.dir)),
	"src/runtime",
);
const run = (source: string, options: object = {}, hot = false) =>
	new Promise<string>((resolve, reject) => {
		const context = {
			resourcePath: "/app/src/routes/posts.remote.ts",
			hot,
			getOptions: () => ({ root: "/app", kit, live: "/live.js", isEnabled: true, ...options }),
			async: () => (error: Error | null, code?: string) =>
				error ? reject(error) : resolve(code ?? ""),
		};
		remoteLoader.call(context, source);
	});

test("names functions as SvelteKit's server does", async () => {
	const { hash } = await import(`${kit}/../utils/hash.js`);
	expect(await run(SERVER)).toContain(`"${hash("src/routes/posts.remote.ts")}/getPosts"`);
});

test("says how to turn remote functions on", async () => {
	expect(run(SERVER, { isEnabled: false })).rejects.toThrow(/remoteFunctions: true/);
});

test("a hot build has a new module for each change of the file, without the change in it", async () => {
	const [one, two] = [await run(SERVER, {}, true), await run(`${SERVER}// more`, {}, true)];
	expect(one).toContain("webpackHot?.accept()");
	expect(one).not.toBe(two);
	expect(two).not.toContain("more");
});

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-remote-"));
afterAll(() => fs.rmSync(root, { recursive: true }));

test("takes the same files for remote ones as SvelteKit", () => {
	for (const file of ["/app/src/a.remote.ts", "/app/src/remote.js", "C:\\app\\a.remote.ts"]) {
		expect(isRemote(file)).toBe(true);
	}
	for (const file of ["/app/src/remote/a.ts", "/app/src/aremote.ts", "/app/a.remote.d/x.ts"]) {
		expect(isRemote(file)).toBe(false);
	}
	const add = (name: string, about: object) => {
		const folder = path.join(root, "node_modules", name, "dist");
		fs.mkdirSync(folder, { recursive: true });
		fs.writeFileSync(path.join(folder, "../package.json"), JSON.stringify({ name, ...about }));
		return path.join(folder, "a.remote.js");
	};
	expect(isRemote(add("made-for-it", { peerDependencies: { "@sveltejs/kit": "3" } }))).toBe(true);
	expect(isRemote(add("other", {}))).toBe(false);
});

test("puts the phone's client in the place of SvelteKit's, and only there", () => {
	const folder = "/x/node_modules/@sveltejs/kit/src/runtime";
	const functions = `${folder}/client/remote-functions`;
	expect(replacement("../client.js", functions)).toBe("remote-client");
	expect(replacement("../../client.js", `${functions}/query`)).toBe("remote-client");
	expect(replacement("../../form-utils.js", functions)).toBe("remote-form-utils");
	expect(replacement("#app/internal/transport", folder)).toBe("remote-client");
	expect(replacement("esm-env", folder)).toBe("remote-env");
	expect(replacement("svelte/events", functions)).toBe("remote-form");
	expect(replacement("svelte/events", "/app/src/lib")).toBeUndefined();
	expect(replacement("./shared.svelte.js", functions)).toBeUndefined();
	expect(replacement("../client.js", "/app/src/lib")).toBeUndefined();
	expect(replacement("esm-env", "/x/node_modules/svelte/src")).toBeUndefined();
});

/** Every file of this version of SvelteKit that the phone runs asks only for what it gets. */
test("knows what SvelteKit's files take from a browser", async () => {
	const read = async (name: string) => {
		const resourcePath = path.join(kit, name);
		let result = "";
		remoteBrowserLoader.call(
			{
				resourcePath,
				getOptions: () => ({ globals: "/globals.js", form: "/form.js" }),
				callback(error, code = "") {
					if (error) throw error;
					result = code;
				},
			},
			await Bun.file(resourcePath).text(),
		);
		return result.split("\n")[0];
	};
	expect(await read("client/remote-functions/form.svelte.js")).toContain("phoneForm");
	expect(await read("client/remote-functions/cache.svelte.js")).toContain("FinalizationRegistry");
	expect(await read("client/remote-functions/shared.svelte.js")).toContain("{ fetch }");
	expect(await read("shared.js")).toContain("{ ReadableFile as File }");
	expect(await read("form-utils.js")).toContain("Blob");
	const { decoders, encoders, ...client } = await Bun.file(
		path.resolve(import.meta.dir, "../../kit/src/native/remote-client.ts"),
	)
		.text()
		.then((code) => new Bun.Transpiler({ loader: "ts" }).scan(code))
		.then(({ exports }) => Object.fromEntries(exports.map((name) => [name, true])));
	expect([decoders, encoders]).toEqual([true, true]);
	const files = new Bun.Glob("client/remote-functions/**/*.js").scanSync(kit);
	for (const file of files) {
		// `query.live` is not on the phone.
		if (file.includes("query-live") || file.endsWith("remote-functions/index.js")) continue;
		const code = await Bun.file(path.join(kit, file)).text();
		for (const [, names = ""] of code.matchAll(
			/import \{([^}]*)\} from '(?:(?:\.\.\/)+client\.js|#app\/(?:paths|state\/client))'/g,
		)) {
			for (const name of names.split(",").map((name) => name.trim())) {
				if (name) expect(client).toHaveProperty(name);
			}
		}
	}
});
