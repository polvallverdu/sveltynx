/// <reference types="bun" />
/**
 * Serves the built site as a host would: `x/` gives `x/index.html`, and text is gzipped. For
 * Lighthouse and the e2e tests. Usage: bun scripts/serve.ts [port] [folder]
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const port = Number(process.argv[2] ?? 4391);
const root = path.resolve(process.argv[3] ?? fileURLToPath(new URL("../dist", import.meta.url)));
const text = /\.(html|css|js|mjs|json|svg|txt|md|xml|wasm)$/;

Bun.serve({
	port,
	async fetch(request) {
		const { pathname } = new URL(request.url);
		let file = path.join(root, decodeURIComponent(pathname));
		if (!file.startsWith(root)) return new Response("No", { status: 403 });
		if (pathname.endsWith("/")) file = path.join(file, "index.html");
		let found = Bun.file(file);
		let status = 200;
		if (!(await found.exists())) {
			found = Bun.file(path.join(root, "404.html"));
			status = 404;
		}
		const headers: Record<string, string> = { "content-type": found.type };
		const gzip =
			text.test(found.name ?? "") && request.headers.get("accept-encoding")?.includes("gzip");
		if (!gzip) return new Response(found, { status, headers });
		headers["content-encoding"] = "gzip";
		return new Response(Bun.gzipSync(new Uint8Array(await found.arrayBuffer())), {
			status,
			headers,
		});
	},
});
console.log(`http://localhost:${port}`);
