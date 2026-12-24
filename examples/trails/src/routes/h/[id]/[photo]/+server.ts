import { error } from "@sveltejs/kit";
import { getPhoto } from "#lib/server/store.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ params }) => {
	const photo = await getPhoto(params.id, params.photo);
	if (!photo) error(404, "There is no such photo");
	// It goes from R2 to the visitor as it comes, and is never in the memory as a whole.
	return new Response(photo.body, {
		headers: {
			"content-type": "image/jpeg",
			"content-length": String(photo.size),
			// Gone soon after the hike is taken down.
			"cache-control": "public, max-age=300",
		},
	});
};
