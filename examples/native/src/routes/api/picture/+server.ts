import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const DOT =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** A picture for those who are signed in only. */
export const GET: RequestHandler = ({ cookies }) => {
	if (cookies.get("pictures") !== "yes") error(403, "Not for you");
	return new Response(Buffer.from(DOT, "base64"), { headers: { "content-type": "image/png" } });
};

/** Signs in or out, for the pictures only. */
export const POST: RequestHandler = async ({ cookies, request }) => {
	const { show } = await request.json();
	if (show) cookies.set("pictures", "yes", { path: "/" });
	else cookies.delete("pictures", { path: "/" });
	return new Response();
};
