import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { launchPersistent } from "../browser.js";

const TYPES = { ".js": "text/javascript", ".html": "text/html", ".wasm": "application/wasm" };

/**
 * Builds the page and serves it as plain static hosting does. Under `/isolated/` it has the two
 * headers that the functions which end in `Sync` need.
 */
export async function serveSite() {
	const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-sqlite-"));
	await build({
		root: fileURLToPath(new URL(".", import.meta.url)),
		configFile: false,
		base: "./",
		logLevel: "error",
		worker: { format: "es" },
		build: { outDir, target: "es2022" },
	});
	const requests = [];
	const server = http.createServer((request, response) => {
		let { pathname } = new URL(request.url, "http://localhost");
		requests.push(pathname);
		if (pathname.startsWith("/isolated/")) {
			pathname = pathname.slice("/isolated".length);
			response.setHeader("cross-origin-opener-policy", "same-origin");
			response.setHeader("cross-origin-embedder-policy", "require-corp");
		}
		const file = path.join(outDir, pathname === "/" ? "index.html" : pathname);
		if (!fs.existsSync(file)) return response.writeHead(404).end();
		response.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
		response.end(fs.readFileSync(file));
	});
	await new Promise((resolve) => server.listen(0, resolve));
	return {
		url: `http://localhost:${server.address().port}/`,
		requests,
		close() {
			server.close();
			server.closeAllConnections();
			fs.rmSync(outDir, { recursive: true, force: true });
		},
	};
}

/** Chrome, or the browser of Playwright that `SQLITE_BROWSER` names: `firefox` or `webkit`. */
export const browserName = process.env.SQLITE_BROWSER ?? "chrome";

/** A profile of its own on the disk, as WebKit keeps no files in a private one. */
export async function openBrowser() {
	const profile = fs.mkdtempSync(path.join(os.tmpdir(), "sveltynx-profile-"));
	const context = await launchPersistent(profile, browserName);
	return {
		context,
		async close() {
			await context.close();
			fs.rmSync(profile, { recursive: true, force: true });
		},
	};
}
