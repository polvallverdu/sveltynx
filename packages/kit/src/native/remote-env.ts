/** `esm-env` for SvelteKit's remote functions: their mistakes are explained in development. */
export const BROWSER = true;
export const DEV: boolean = process.env.NODE_ENV !== "production";
export const NODE = false;
