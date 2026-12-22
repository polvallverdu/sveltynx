import { defineRouteMiddleware } from "@astrojs/starlight/route-data";

/** Says where the page's markdown is, for what reads a page's `<head>`. */
export const onRequest = defineRouteMiddleware((context) => {
	const { entry, head } = context.locals.starlightRoute;
	if (entry.id === "404") return;
	const slug = entry.id === "" ? "index" : entry.id;
	head.push({
		tag: "link",
		attrs: { rel: "alternate", type: "text/markdown", href: `/${slug}.md` },
	});
});
