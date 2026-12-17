/// <reference lib="dom" />
/** A browser has no store, so nothing is available. */
export async function isAvailableAsync(): Promise<boolean> {
	return false;
}

export async function requestReview(): Promise<void> {
	console.warn(
		"StoreReview.requestReview(): Couldn't link to store, please make sure the `android.playStoreUrl` & `ios.appStoreUrl` fields are filled out in your `sveltynx.config.js`",
	);
}

export function storeUrl(): string | null {
	return null;
}

export async function hasAction(): Promise<boolean> {
	return false;
}
