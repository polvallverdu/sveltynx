import { rows } from "#lib/server/rows.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => ({ rows });
