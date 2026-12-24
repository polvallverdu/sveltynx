import type { Handle } from "@sveltejs/kit/hooks";

/** For every page. Files such as pictures get theirs from `_headers`. */
const HEADERS = {
	"x-content-type-options": "nosniff",
	"x-frame-options": "DENY",
	// The address of a page is all that it takes to see it, so other websites do not learn it.
	"referrer-policy": "strict-origin-when-cross-origin",
	"permissions-policy": "camera=(self), geolocation=(self), microphone=(self), payment=(), usb=()",
	"strict-transport-security": "max-age=31536000",
};

export const handle: Handle = async ({ event, resolve }) => {
	const response = await resolve(event);
	for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
	// What people publish is for who has the link: photos and the data of a page too.
	if (event.url.pathname.startsWith("/h/"))
		response.headers.set("x-robots-tag", "noindex, noimageindex");
	return response;
};
