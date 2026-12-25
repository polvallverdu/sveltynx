import { afterAll, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { hasServerLoad, scanRoutes } from "../src/routes.js";

const FILES = [
	"+layout.svelte",
	"+layout.server.js",
	"+error.svelte",
	"+page.svelte",
	"about/+page.svelte",
	"about/+page.js",
	"about/+page.server.ts",
	"(app)/+layout.svelte",
	"(app)/notes/+page.svelte",
	"(app)/notes/+layout.server.js",
	"(app)/notes/[id]/+page.svelte",
	"(app)/notes/[id]/+error.svelte",
	"(app)/notes/[id]/edit/+page@(app).svelte",
	"(app)/notes/[id]/print/+page@.svelte",
	"(app)/deep/+layout@.svelte",
	"(app)/deep/er/+page.svelte",
	"api/+server.js",
	"blog/[...rest]/+page.svelte",
	"blog/+error.svelte",
	"notes.test.js",
	"old/+page.server.js",
];

const root = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-routes-"));
afterAll(() => fs.rmSync(root, { recursive: true }));
for (const file of FILES) {
	fs.mkdirSync(path.dirname(path.join(root, "src/routes", file)), { recursive: true });
	fs.writeFileSync(path.join(root, "src/routes", file), "");
}

/** The server numbers a page's nodes, so the phone has to count them the way SvelteKit does. */
test("finds the pages SvelteKit finds, inside the same layouts and error pages", async () => {
	const kit = path.dirname(Bun.resolveSync("@sveltejs/kit/package.json", import.meta.dir));
	const { default: createManifest } = await import(
		pathToFileURL(path.join(kit, "src/core/sync/create_manifest_data/index.js")).href
	);
	const files = (name: string) => path.join(root, name);
	const theirs = createManifest(
		{
			extensions: [".svelte"],
			moduleExtensions: [".js", ".ts"],
			router: { type: "pathname" },
			files: {
				routes: files("src/routes"),
				assets: files("static"),
				params: files("src/params"),
				hooks: { client: files("a"), server: files("b"), universal: files("c") },
			},
		},
		root,
	);
	const clean = (file: string | undefined) =>
		file?.startsWith("src/routes/") ? file.slice("src/routes/".length) : undefined;
	const expected = theirs.routes
		.filter((route: { page: unknown }) => route.page)
		.map(
			({
				id,
				page,
			}: {
				id: string;
				page: Record<"layouts" | "errors", number[]> & { leaf: number };
			}) => ({
				id,
				layouts: page.layouts.map((index) => clean(theirs.nodes[index]?.component)),
				servers: page.layouts.map((index) => clean(theirs.nodes[index]?.server)),
				errors: page.errors.map((index) => clean(theirs.nodes[index]?.component)),
				leaf: clean(theirs.nodes[page.leaf].component),
			}),
		);

	const ours = scanRoutes(files("src/routes"));
	const relative = (file: string | undefined) => file && path.relative(files("src/routes"), file);
	const found = ours.routes.map(({ id, layouts, errors, leaf }) => ({
		id,
		layouts: layouts.map((index) => relative(ours.nodes[index as number]?.component)),
		servers: layouts.map((index) => relative(ours.nodes[index as number]?.server)),
		errors: errors.map((index) => relative(ours.errors[index as number])),
		leaf: relative(ours.nodes[leaf]?.component),
	}));
	const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
	expect(found.length).toBe(9);
	expect(found.sort(byId)).toEqual(expected.sort(byId));
});

test("asks the server only for pages that load something there", () => {
	const file = path.join(root, "+page.server.js");
	const loads = (code: string) => {
		fs.writeFileSync(file, code);
		return hasServerLoad(file);
	};
	expect(loads("export const actions = { save() {} };")).toBe(false);
	expect(loads("export const load = () => ({});")).toBe(true);
	expect(loads('export { load } from "#lib/server/page.js";')).toBe(true);
	expect(loads('export * from "#lib/server/page.js";')).toBe(true);
	expect(hasServerLoad(undefined)).toBe(false);
});
