// A new app from the packages' tarballs, while it is developed. In this repository the packages are
// links, which Vite reads as the app's own code. In an app they are not, and Vite prepares packages.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { stripVTControlCharacters } from "node:util";
import { launch } from "./browser.js";
import { packed, remove, run } from "./packed.js";

const folder = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-"));
let app;
let browser;
before(async () => {
	app = packed(folder)("app");
	// The server sends nothing of this page, so the browser draws it also when it is the first one.
	fs.writeFileSync(path.join(app, "src/routes/about/+page.ts"), "export const ssr = false;\n");
	browser = await launch();
});
after(async () => {
	await browser?.close();
	remove(folder);
});

/** Starts Vite in the app. `said` has what it wrote. */
async function develop() {
	const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--port", "0"], {
		cwd: app,
		stdio: ["ignore", "pipe", "pipe"],
	});
	const server = { said: "", close: () => vite.kill() };
	server.url = await new Promise((resolve, reject) => {
		const read = (part) => {
			server.said += stripVTControlCharacters(String(part));
			const [url] = /http:\/\/localhost:\d+/.exec(server.said) ?? [];
			if (url) resolve(url);
		};
		vite.stdout.on("data", read);
		vite.stderr.on("data", read);
		vite.once("exit", () => reject(new Error(`Vite stopped\n${server.said}`)));
	});
	return server;
}

/** `<view>` and `<text>` as they are written would be SVG's, which have no size here. */
async function hasHeader(page) {
	const header = page.locator(".sveltynx-header");
	await header.waitFor({ state: "attached" });
	assert.equal(await header.evaluate((node) => node.namespaceURI), "http://www.w3.org/1999/xhtml");
	assert.ok((await header.boundingBox()).height > 40);
	await header.getByText("About").waitFor();
}

/** What Bun may do with the packages: put them in one folder, or each in one of its own. */
for (const linker of ["hoisted", "isolated"]) {
	test(`a page that the browser draws has its controls, with ${linker} packages`, async () => {
		fs.writeFileSync(path.join(app, "bunfig.toml"), `[install]\nlinker = "${linker}"\n`);
		for (const name of ["node_modules", "bun.lock"]) remove(path.join(app, name));
		run(app, "bun", "install");
		const server = await develop();
		const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
		// The first answer waits until Vite has read the whole app.
		page.setDefaultTimeout(120_000);
		const errors = [];
		page.on("pageerror", (error) => errors.push(error.message));
		try {
			await page.goto(server.url, { waitUntil: "networkidle" });
			await page.evaluate(() => {
				window.isSame = true;
			});
			await page.getByText("Open a screen").click();
			await page.waitForURL(`${server.url}/about`);
			await hasHeader(page);
			// Vite loads the page again when it finds a package late, and what was typed is gone.
			assert.ok(await page.evaluate(() => window.isSame), `loaded again\n${server.said}`);
			await page.goto(`${server.url}/about`);
			await hasHeader(page);
			assert.deepEqual(errors, []);
		} finally {
			await page.close();
			server.close();
		}
	});
}
