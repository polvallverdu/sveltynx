import { redirect } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

/** A new note gets its id on the device, so it needs no connection. */
export const load: PageLoad = () => redirect(307, `/notes/${crypto.randomUUID()}?new`);
