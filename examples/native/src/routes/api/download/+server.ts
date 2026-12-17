import { createHash } from "node:crypto";
import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const PIECE = 64 * 1024;

/** `?size=` bytes, or a part of them. With `?slow`, a piece comes every 50 ms. */
export const GET: RequestHandler = ({ url, request, cookies }) => {
	const size = Number(url.searchParams.get("size") ?? 100_000);
	if (url.searchParams.has("missing")) error(404, "Nothing here");
	cookies.set("files", "yes", { path: "/" });
	const bytes = Uint8Array.from({ length: size }, (_, at) => (at * 7 + (at >> 8)) & 255);
	const sha256 = createHash("sha256").update(bytes).digest("hex");
	const range = /^bytes=(\d+)-$/.exec(request.headers.get("range") ?? "");
	let at = range ? Number(range[1]) : 0;
	return new Response(
		new ReadableStream({
			async pull(controller) {
				if (at >= size) return controller.close();
				if (url.searchParams.has("slow")) await new Promise((done) => setTimeout(done, 50));
				controller.enqueue(bytes.slice(at, at + PIECE));
				at += PIECE;
			},
		}),
		{
			status: range ? 206 : 200,
			headers: {
				"content-type": "application/octet-stream",
				"content-length": String(size - at),
				"content-disposition": 'attachment; filename="what came.bin"',
				"accept-ranges": "bytes",
				etag: `"${sha256}"`,
				"x-from": String(at),
				"x-sha256": sha256,
				...(range && { "content-range": `bytes ${at}-${size - 1}/${size}` }),
			},
		},
	);
};
