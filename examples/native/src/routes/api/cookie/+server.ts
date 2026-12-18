import type { RequestHandler } from "./$types";

/** `?set=name=value` sets a cookie. The title says which cookies came, for /web-view. */
export const GET: RequestHandler = ({ url, request }) => {
	const headers = new Headers({ "content-type": "text/html" });
	const set = url.searchParams.get("set");
	if (set) headers.set("set-cookie", `${set}; Path=/`);
	const came = (request.headers.get("cookie") ?? "").replace(/[<&]/g, "");
	return new Response(`<!doctype html><title>cookies ${came}</title><p>${came}</p>`, { headers });
};
