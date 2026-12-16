// One component, built as a SvelteKit website and as a Lynx app. Both must do the same things.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
import { launch, servePreview } from "./browser.js";

const example = fileURLToPath(new URL("../../examples/hello", import.meta.url));
let browser;
before(async () => {
	browser = await launch();
});
after(() => browser.close());

const targets = {
	"SvelteKit website": async () => {
		const server = await preview({ root: example, preview: { port: 0 }, logLevel: "error" });
		return { url: server.resolvedUrls.local[0], close: () => server.close() };
	},
	"Lynx web preview": () => servePreview(`${example}/dist/main.web.bundle`),
};

for (const [name, serve] of Object.entries(targets)) {
	describe(name, () => {
		let server;
		let page;
		const errors = [];
		before(async () => {
			server = await serve();
			page = await browser.newPage({ viewport: { width: 390, height: 700 } });
			page.on("pageerror", (error) => errors.push(error.message));
			await page.goto(server.url, { waitUntil: "networkidle" });
			await page.locator("#letters").waitFor();
		});
		after(async () => {
			await page.close();
			await server.close();
		});

		const shows = async (id, text) => {
			await page.locator(`#${id}`).filter({ hasText: text }).waitFor({ timeout: 5000 });
		};

		test("draws the styles", async () => {
			const color = await page
				.locator("#add")
				.evaluate((node) => getComputedStyle(node).backgroundColor);
			assert.equal(color, "rgb(255, 62, 0)");
		});
		test("counts taps", async () => {
			await page.locator("#add").click();
			await page.locator("#add").click();
			await shows("count", "Count 2, double 4");
		});
		test("moves keyed rows", async () => {
			await page.locator("#rotate").click();
			await shows("letters", /c\s*a\s*b/);
		});
		test("adds and removes a block", async () => {
			await page.locator("#toggle").click();
			await shows("details", "One component");
			await page.locator("#toggle").click();
			await page.locator("#details").waitFor({ state: "detached" });
		});
		test("throws nothing", () => assert.deepEqual(errors, []));
	});
}

test("the website comes from the server, and works with a keyboard", async () => {
	const server = await targets["SvelteKit website"]();
	try {
		const html = await (await fetch(server.url)).text();
		assert.match(html, /<x-text[^>]*>Count 0, double 0<\/x-text>/);
		const page = await browser.newPage();
		await page.goto(server.url, { waitUntil: "networkidle" });
		await page.locator("#add").focus();
		await page.keyboard.press("Enter");
		await page.locator("#count").filter({ hasText: "Count 1" }).waitFor({ timeout: 5000 });
		await page.close();
	} finally {
		await server.close();
	}
});
