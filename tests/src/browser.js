import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, firefox, webkit } from "playwright-core";

const TYPES = {
	".js": "text/javascript",
	".css": "text/css",
	".wasm": "application/wasm",
};

const chrome = process.env.CHROME_PATH
	? { executablePath: process.env.CHROME_PATH }
	: { channel: "chrome" };

export const launch = (args = []) => chromium.launch({ args, ...chrome });

/** With a profile in `folder`. The name can also be `firefox` or `webkit`, which Playwright installs. */
export const launchPersistent = (folder, name = "chrome") =>
	name === "chrome"
		? chromium.launchPersistentContext(folder, chrome)
		: { firefox, webkit }[name].launchPersistentContext(folder);

/** Serves `bundle` in Lynx's web preview. */
export async function servePreview(bundle) {
	const client = path.dirname(
		path.dirname(
			path.dirname(fileURLToPath(import.meta.resolve("@lynx-js/web-core/client.prod.js"))),
		),
	);
	const html = `<!doctype html><link rel="icon" href="data:,">
		<link rel="stylesheet" href="/static/css/client.css">
		<style>body { margin: 0 } lynx-view { display: block; width: 390px; height: 700px }</style>
		<script type="module" src="/static/js/client.js"></script>
		<lynx-view url="/app.web.bundle"></lynx-view>`;
	const server = http.createServer((request, response) => {
		// The preview shares memory between its threads, which browsers allow only with these.
		response.setHeader("cross-origin-opener-policy", "same-origin");
		response.setHeader("cross-origin-embedder-policy", "require-corp");
		const { pathname } = new URL(request.url, "http://localhost");
		if (pathname === "/") {
			response.setHeader("content-type", "text/html");
			response.end(html);
			return;
		}
		const file = pathname === "/app.web.bundle" ? bundle : path.join(client, pathname);
		if (!fs.existsSync(file)) {
			response.writeHead(404).end();
			return;
		}
		response.setHeader("content-type", TYPES[path.extname(file)] ?? "application/octet-stream");
		response.end(fs.readFileSync(file));
	});
	await new Promise((resolve) => server.listen(0, resolve));
	return { url: `http://localhost:${server.address().port}/`, close: () => server.close() };
}
