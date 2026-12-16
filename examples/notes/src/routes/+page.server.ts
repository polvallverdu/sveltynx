import { userIn } from "#lib/server/session.ts";
import { listNotes } from "#lib/server/store.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals }) => listNotes(userIn(locals));
