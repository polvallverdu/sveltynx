import type { PageServerLoad } from "./$types";

// Runs on your server, for the website and for the phone.
export const load: PageServerLoad = () => ({ greeting: "Hello from your server" });
