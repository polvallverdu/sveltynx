import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

/** The headers that came. */
export const GET: RequestHandler = ({ request }) => json(Object.fromEntries(request.headers));
