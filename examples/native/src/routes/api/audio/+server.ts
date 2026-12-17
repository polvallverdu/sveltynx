import fs from "node:fs";
import { media } from "#lib/server/media.ts";
import type { RequestHandler } from "./$types";

/** The tone of static/media, only for who sends the header. Players have to be able to send it. */
export const GET: RequestHandler = ({ request }) => {
	if (request.headers.get("x-key") !== "open") return new Response("no key", { status: 403 });
	return media(fs.readFileSync("static/media/tone.mp3"), "audio/mpeg", request);
};
