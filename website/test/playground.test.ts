// The playground's links, and what its page says about the native modules.
import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { hashOf, LIMIT, LinkError, linkTo, readHash } from "../src/playground/link.js";
import {
	allowed,
	fit,
	roomFor,
	VIEWS,
	viewOf,
	widthIn,
	withWidth,
} from "../src/playground/size.js";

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

describe("the preview's width", () => {
	test("is in the link, and the code of the link stays whole", async () => {
		const code = "<text>Hello</text>";
		const plain = await hashOf(code);
		for (const width of [820, 1180, 1280, 700]) {
			const hash = withWidth(plain, width);
			expect(widthIn(hash)).toBe(width);
			expect(await readHash(hash)).toEqual({ code });
			// Another choice takes its place, and a phone's is not written.
			expect(widthIn(withWidth(hash, 500))).toBe(500);
			expect(withWidth(hash, VIEWS.phone)).toBe(plain);
		}
		expect(withWidth("#demo=wide", 820)).toBe("#demo=wide&view=tablet");
		expect(await readHash("#demo=wide&view=tablet")).toEqual({ demo: "wide" });
	});
	test("can be in a link without code", async () => {
		expect(withWidth("", 1280)).toBe("#view=desktop");
		expect(withWidth("#what-works-here", 1180)).toBe("#view=tablet-landscape");
		expect(withWidth("#view=desktop", VIEWS.phone)).toBe("");
		expect(await readHash("#view=desktop")).toEqual({});
	});
	test("is a phone's in a link from before, or with a view that is none", async () => {
		const old = await hashOf("<text>Old</text>");
		for (const hash of ["", old, "#demo=home", "#what-works-here"]) {
			expect(widthIn(hash)).toBe(VIEWS.phone);
		}
		for (const view of ["watch", "", "-5", "1e3", "toString", "123456789"]) {
			expect(widthIn(`#demo=home&view=${view}`)).toBe(VIEWS.phone);
		}
		expect(widthIn("#view=9999")).toBe(1920);
		expect(widthIn("#view=1")).toBe(320);
		expect(allowed(400.4)).toBe(400);
	});
	test("has a name when it is one of the views", () => {
		expect(viewOf(820)).toBe("tablet");
		expect(viewOf(821)).toBeUndefined();
		expect([390, 820, 1180].map(roomFor)).toEqual(["small", "medium", "large"]);
	});
	test("fits the space, and never grows", () => {
		// Enough space: the device's own size.
		expect(fit(390, { width: 1000, height: 2000 }, 8)).toEqual({ height: 844, scale: 1 });
		// Less height only makes it shorter, down to a limit.
		expect(fit(390, { width: 1000, height: 616 }, 8)).toEqual({ height: 600, scale: 1 });
		for (const width of [320, 390, 820, 1180, 1280, 1920]) {
			for (const space of [
				{ width: 300, height: 600 },
				{ width: 560, height: 420 },
				{ width: 1300, height: 700 },
			]) {
				const { height, scale } = fit(width, space, 8);
				expect(scale).toBeLessThanOrEqual(1);
				expect((width + 16) * scale).toBeLessThanOrEqual(space.width + 0.01);
				expect((height + 16) * scale).toBeLessThanOrEqual(space.height + 0.01);
				if (width === 820) expect(height).toBeGreaterThan(width);
			}
		}
		// A page without a layout yet.
		expect(fit(820, { width: 0, height: 0 }).scale).toBe(1);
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
