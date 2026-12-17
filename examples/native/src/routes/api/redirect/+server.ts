import type { RequestHandler } from "./$types";

/** Leads to `?to=`, also on another host, which SvelteKit's `redirect` refuses. */
export const GET: RequestHandler = ({ url }) =>
	new Response(null, { status: 302, headers: { location: url.searchParams.get("to") ?? "/" } });
