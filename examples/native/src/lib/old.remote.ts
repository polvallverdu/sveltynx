import { query } from "$app/server";

/** Nothing here calls it any more. An app of last year still does, and hooks.server.ts keeps it. */
export const getGreeting = query(() => "Hello to an old app");
