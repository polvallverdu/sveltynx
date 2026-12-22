import { fail, redirect } from "@sveltejs/kit";
import { samples } from "#lib/samples/photos.ts";
import { readHike } from "#lib/server/read-hike.ts";
import { publish, unpublish } from "#lib/server/store.ts";
import type { Actions, PageServerLoad } from "./$types";

/** Bytes. */
const BIGGEST_PHOTO = 12_000_000;

export const load: PageServerLoad = () => redirect(303, "/");

function parse(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** The app sends its forms here. It has no accounts: whoever has a hike's key can change it. */
export const actions = {
	publish: async ({ request }) => {
		const form = await request.formData();
		const hike = readHike(parse(String(form.get("hike"))));
		if (!hike) return fail(400, { error: "This is not a hike" });
		const photos = new Map<string, Uint8Array>();
		for (const { name } of hike.photos) {
			// The website has the pictures of the example hikes itself.
			if (samples[name]) continue;
			const file = form.get(name);
			if (!(file instanceof File) || file.size > BIGGEST_PHOTO) {
				return fail(400, { error: "A photo is missing or too large" });
			}
			const bytes = new Uint8Array(await file.arrayBuffer());
			// A JPEG starts with these, whatever its name says.
			if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
				return fail(400, { error: "A photo is not a JPEG" });
			photos.set(name, bytes);
		}
		const [id, key] = [form.get("id"), form.get("key")].map((value) => String(value ?? ""));
		const done = await publish(hike, photos, id && key ? { id, key } : undefined);
		return done ?? fail(403, { error: "This hike is not yours, or it was taken down" });
	},
	remove: async ({ request }) => {
		const form = await request.formData();
		const done = await unpublish(String(form.get("id")), String(form.get("key")));
		return done ? { removed: true } : fail(403, { error: "This hike is not yours" });
	},
} satisfies Actions;
