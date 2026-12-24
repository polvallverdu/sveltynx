/// <reference types="sveltynx/ambient" />

// See https://svelte.dev/docs/kit/types#app.d.ts for what goes in here.
declare global {
	namespace App {} //? !sign-in
	//? sign-in {
	namespace App {
		interface Locals {
			/** Who is signed in. src/hooks.server.ts finds out for every request. */
			user: import("#lib/server/accounts.ts").User | null;
		}
	}
	//? }
}

export {};
