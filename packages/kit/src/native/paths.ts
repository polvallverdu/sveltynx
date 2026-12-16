import { getRouter } from "./router.js";
import { resolve_route } from "./routing.js";

export const base = "";
export const assets = "";

export function resolve(id: string, params?: Record<string, string>): string {
	return id.startsWith("/") ? resolve_route(id, params) : `/${id}`;
}
export const resolveRoute = resolve;

/** Files in `static` are on the website. */
export const asset = (file: string): string =>
	getRouter().resolve(`/${file.replace(/^\//, "")}`).href;

export async function match(url: string | URL) {
	const router = getRouter();
	const found = await router.loader.match(router.resolve(url));
	return found && { id: found.route.id, params: found.params };
}
