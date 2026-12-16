/// <reference types="sveltynx/ambient" />

declare global {
	namespace App {
		interface Locals {
			user: import("#lib/server/store.ts").User | null;
		}
	}
}

export {};
