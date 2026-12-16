// A page styled with Tailwind, built as a SvelteKit website and as a Lynx app.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { preview } from "vite";
import { launch, servePreview } from "./browser.js";

const example = fileURLToPath(new URL("../../examples/tailwind", import.meta.url));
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
			await page.locator("#list").waitFor();
			if (process.env.SCREENSHOTS) {
				await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name.split(" ")[0]}.png` });
			}
		});
		after(async () => {
			await page.close();
			await server.close();
		});

		const style = (selector, property) =>
			page
				.locator(selector)
				.first()
				.evaluate((node, property) => getComputedStyle(node)[property], property);
		const shows = (id, text) =>
			page.locator(`#${id}`).filter({ hasText: text }).waitFor({ timeout: 5000 });

		test("draws Tailwind's classes", async () => {
			assert.equal(await style("#add", "backgroundColor"), "rgb(234, 88, 12)");
			assert.equal(await style("#add", "borderTopLeftRadius"), "8px");
			assert.equal(await style("#title", "fontSize"), "30px");
			assert.equal(await style("#list", "rowGap"), "4px");
		});
		test("changes classes with state", async () => {
			await page.locator("#add").click();
			await shows("count", /Tapped\s*1\s*times/);
			assert.equal(await style("#reset", "backgroundColor"), "rgb(30, 41, 59)");
			await page.locator("#done").click();
			await shows("done", "Undo");
			assert.equal(await style("#list > *", "color"), "rgb(22, 163, 74)");
		});
		test("throws nothing", () => assert.deepEqual(errors, []));
	});
}
