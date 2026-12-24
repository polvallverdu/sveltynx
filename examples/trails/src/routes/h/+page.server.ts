import { fail, redirect } from "@sveltejs/kit";
import { PHOTO_SIZE } from "#lib/publish.ts";
import { cleanJpeg } from "#lib/server/jpeg.ts";
import { isCalm, visitorOf, whyNot } from "#lib/server/limits.ts";
import { isSample, readHike } from "#lib/server/read-hike.ts";
import { publish, unpublish } from "#lib/server/store.ts";
import type { Actions, PageServerLoad } from "./$types";

/** Bytes. The app makes photos of about 300 kB. */
const BIGGEST_PHOTO = 2_000_000;
/** Of the hike and its photos. A Worker has 128 MB of memory for all that it does at once. */
const BIGGEST_HIKE = 16_000_000;

export const load: PageServerLoad = () => redirect(303, "/");

function parse(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

const slowDown = () => fail(429, { error: "That was a lot at once. Try again in a minute." });

/** The app sends its forms here. It has no accounts: whoever has a hike's key can change it. */
export const actions = {
	publish: async ({ request, getClientAddress }) => {
		const address = getClientAddress();
		if (!(await isCalm(address))) return slowDown();
		// Before anything of it is read.
		const size = Number(request.headers.get("content-length") ?? Number.NaN);
		if (!(size <= BIGGEST_HIKE)) {
			return fail(413, { error: "The photos are too large together. Publish it with fewer." });
		}
		const form = await request.formData();
		const hike = readHike(parse(String(form.get("hike"))));
		if (!hike) return fail(400, { error: "This is not a hike" });
		const problem = await whyNot(await visitorOf(address));
		if (problem) return fail(429, { error: problem });

		const names = hike.photos.map(({ name }) => name).filter((name) => !isSample(name));
		const photo = async (name: string) => {
			const file = form.get(name);
			if (!(file instanceof File) || file.size > BIGGEST_PHOTO) return undefined;
			return cleanJpeg(new Uint8Array(await file.arrayBuffer()), PHOTO_SIZE);
		};
		const [id, key] = [form.get("id"), form.get("key")].map((value) => String(value ?? ""));
		const done = await publish(hike, names, photo, id && key ? { id, key } : undefined);
		if (done === "not yours") {
			return fail(403, { error: "This hike is not yours, or it is not there any more" });
		}
		if (done === "no photo") {
			return fail(400, { error: "A photo is missing, too large, or not a JPEG" });
		}
		return done;
	},
	remove: async ({ request, getClientAddress }) => {
		if (!(await isCalm(getClientAddress()))) return slowDown();
		const form = await request.formData();
		const done = await unpublish(String(form.get("id")), String(form.get("key")));
		return done ? { removed: true } : fail(403, { error: "This hike is not yours" });
	},
} satisfies Actions;
