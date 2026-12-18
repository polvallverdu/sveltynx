import { defineEnvVars } from "@sveltejs/kit/env";

export const variables = defineEnvVars({
	// A key of your own RevenueCat project, for the purchases page: a Test Store key (test_) for every
	// platform, or the key of the store the app is built for. Without one the page checks the errors.
	REVENUECAT_API_KEY: { public: true, schema: (value) => value ?? "" },
});
