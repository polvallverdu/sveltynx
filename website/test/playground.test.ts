// The playground's links, and what its page says about the native modules.
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { hashOf, LIMIT, LinkError, linkTo, readHash } from "../src/playground/link.js";

const root = path.resolve(import.meta.dir, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("a link", () => {
	test("gives the code back", async () => {
		const code = `<text>"é" 日本 🎉 #&?=+/ ${"long ".repeat(5000)}</text>\n`;
		const hash = await hashOf(code);
		expect(hash).toMatch(/^#code=[\w-]+$/);
		expect(hash.length).toBeLessThan(1000);
		expect(await readHash(hash)).toEqual({ code });
		expect(await linkTo(code)).toBe(`/playground/${hash}`);
		expect(await readHash(await hashOf(""))).toEqual({ code: "" });
	});
	test("can name an example", async () => {
		expect(await readHash("#demo=scroll-list")).toEqual({ demo: "scroll-list" });
		expect(await readHash("")).toEqual({});
		expect(await readHash("#what-works-here")).toEqual({});
	});
	test("that is cut off or not one says so", async () => {
		const hash = await hashOf(read("examples/docs/src/demos/gallery.svelte"));
		for (const wrong of [hash.slice(0, -40), "#code=!!!", "#code=aGVsbG8"]) {
			expect(readHash(wrong)).rejects.toBeInstanceOf(LinkError);
		}
	});
	test("does not unpack to more than the limit", () => {
		const bomb = deflateRawSync(Buffer.alloc(200 * LIMIT)).toString("base64url");
		expect(bomb.length).toBeLessThan(LIMIT);
		expect(readHash(`#code=${bomb}`)).rejects.toThrow("too long");
	});
});

describe("the native modules", () => {
	const runner = read("examples/docs/src/lib/playground.ts");
	test("that run are the ones the page names", () => {
		const runs = [...runner.matchAll(/^\t"@sveltynx\/([\w-]+)": /gm)].map(([, name]) => name);
		const said = read("website/src/content/docs/playground.mdx").match(
			/^These have a website.*?speech`/m,
		);
		const named = [...(said?.[0] ?? "").matchAll(/`(?:@sveltynx\/)?([\w-]+)`/g)].map(
			([, name]) => name,
		);
		expect(runs.length).toBeGreaterThan(5);
		expect(named).toEqual(runs);
	});
	test("that need a phone exist", () => {
		const list = runner.slice(
			runner.indexOf("phoneOnly = new Set("),
			runner.indexOf("].map((name)"),
		);
		const names = [...list.matchAll(/"([\w-]+)"/g)].map(([, name]) => name);
		expect(names.length).toBeGreaterThan(5);
		for (const name of names) {
			expect(fs.existsSync(path.join(root, `modules/${name}/package.json`)), name).toBeTrue();
		}
	});
});
