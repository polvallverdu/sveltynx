import type { LayoutServerLoad } from "./$types";

/** The name that the page /form keeps in a cookie. */
export const load: LayoutServerLoad = ({ cookies }) => ({ name: cookies.get("name") ?? null });
