import fs from "node:fs";
import { media } from "#lib/server/media.ts";
import type { RequestHandler } from "./$types";

/** The names whose film is gone, as if the network were: the video checks play them from the cache. */
const gone = new Set<string>();

/** The test film of static/media, with ranges as players ask for them, until POST takes it away. */
export const GET: RequestHandler = ({ url, request }) => {
	if (gone.has(url.searchParams.get("name") ?? "")) return new Response("gone", { status: 503 });
	return media(fs.readFileSync("static/media/film.mp4"), "video/mp4", request);
};

export const POST: RequestHandler = ({ url }) => {
	gone.add(url.searchParams.get("name") ?? "");
	return new Response(null, { status: 204 });
};
