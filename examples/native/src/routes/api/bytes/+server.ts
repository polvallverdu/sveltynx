import type { RequestHandler } from "./$types";

/** Sends back what came. */
export const POST: RequestHandler = async ({ request }) =>
	new Response(await request.arrayBuffer());
