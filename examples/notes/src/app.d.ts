/// <reference types="sveltynx/ambient" />

// See https://svelte.dev/docs/kit/types#app.d.ts for what goes in here.
declare global {
	namespace App {
		interface Locals {
			/** Of the website. A remote query cannot ask for `event.url`. */
			origin: string;
			user?: import("#lib/server/auth.ts").User;
			session?: import("#lib/server/auth.ts").Session;
		}
	}
}

export {};
