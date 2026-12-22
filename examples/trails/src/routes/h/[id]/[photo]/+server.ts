import { error } from "@sveltejs/kit";
import { getPhoto } from "#lib/server/store.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params }) => {
	const photo = await getPhoto(params.id, params.photo);
	if (!photo) error(404, "There is no such photo");
	return new Response(new Uint8Array(photo), {
		headers: {
			"content-type": "image/jpeg",
			"x-content-type-options": "nosniff",
			// Gone soon after the hike is taken down.
			"cache-control": "public, max-age=300",
		},
	});
};
