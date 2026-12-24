import type { PageServerLoad } from "./$types";

/** The page opens before the promise is there on the website. On the phone it waits for all of it. */
export const load: PageServerLoad = () => ({
	promised: new Promise<string>((resolve) => setTimeout(resolve, 200, "kept")),
});
