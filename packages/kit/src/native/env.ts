/** `true`, as in SvelteKit's client: the app is not being rendered on a server. */
export const browser = true;
export const dev: boolean = process.env.NODE_ENV !== "production";
export const building = false;
export const version = "app";
