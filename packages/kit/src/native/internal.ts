/**
 * SvelteKit's `#internal` on the phone, which has no `window` to ask for the address that `redirect()`
 * compares with. The build puts it in place of the browser's.
 */
import { getRouter } from "./router.js";

export * from "#kit/internal";
export const get_origin = (): string => getRouter().resolve("/").origin;
