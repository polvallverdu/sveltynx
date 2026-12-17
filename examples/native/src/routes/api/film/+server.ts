import fs from "node:fs";
import type { RequestHandler } from "./$types";

/** The names whose film is gone, as if the network were: the video checks play them from the cache. */
const gone = new Set<string>();

/** The test film of static/media, with ranges as players ask for them, until POST takes it away. */
export const GET: RequestHandler = ({ url, request }) => {
	if (gone.has(url.searchParams.get("name") ?? "")) return new Response("gone", { status: 503 });
	const film = fs.readFileSync("static/media/film.mp4");
	const range = /bytes=(\d+)-(\d*)/.exec(request.headers.get("range") ?? "");
	if (!range) {
		return new Response(film, {
			headers: {
				"content-type": "video/mp4",
				"accept-ranges": "bytes",
				"content-length": String(film.length),
			},
		});
	}
	const start = Number(range[1]);
	const end = range[2] ? Math.min(Number(range[2]), film.length - 1) : film.length - 1;
	return new Response(film.subarray(start, end + 1), {
		status: 206,
		headers: {
			"content-type": "video/mp4",
			"accept-ranges": "bytes",
			"content-range": `bytes ${start}-${end}/${film.length}`,
			"content-length": String(end - start + 1),
		},
	});
};

export const POST: RequestHandler = ({ url }) => {
	gone.add(url.searchParams.get("name") ?? "");
	return new Response(null, { status: 204 });
};
