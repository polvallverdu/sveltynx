import { listNotes } from "#lib/server/store.js";

export const load = ({ locals }) => listNotes(locals.user);
