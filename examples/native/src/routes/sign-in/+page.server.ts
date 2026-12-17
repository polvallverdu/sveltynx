import { userOf } from "#lib/server/session.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ cookies }) => ({ user: userOf(cookies) });
