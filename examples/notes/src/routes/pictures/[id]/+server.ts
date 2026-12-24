import { env } from "cloudflare:workers";
import { error } from "@sveltejs/kit";
import { open } from "#lib/server/pictures.ts";
import { signedIn } from "#lib/server/visitor.ts";
import type { RequestHandler } from "./$types";

/** A picture, for its owner only. `?small` is the one for lists. */
export const GET: RequestHandler = async ({ params, url }) => {
	const { db, user } = signedIn();
	const picture = await open(
		db,
		{ bucket: env.PICTURES },
		user,
		params.id,
		url.searchParams.has("small"),
	);
	if (!picture) error(404, "There is no such picture");
	const headers = {
		"content-type": "image/webp",
		"content-length": String(picture.size),
		// A picture never changes. Only this browser may keep it, and not for long.
		"cache-control": "private, max-age=86400, immutable",
		"content-security-policy": "default-src 'none'",
	};
	return new Response(picture.body as ReadableStream, { headers });
};
