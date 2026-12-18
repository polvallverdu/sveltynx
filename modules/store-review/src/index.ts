import { openUrl } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";

const storeReview = nativeModule("StoreReview");

/** Whether the installed app can request the store’s built-in rating screen. */
export async function isAvailableAsync(): Promise<boolean> {
	return storeReview.callAsync("isAvailable");
}

/**
 * Shows the store's own screen to rate the app, without leaving it. The store decides if it shows
 * it, and an app can ask only a few times in a period, so it may do nothing. Where there is no such
 * screen, it opens the app's page in the store, if `sveltynx.config.js` has its address.
 */
export async function requestReview(): Promise<void> {
	if (await isAvailableAsync()) {
		await storeReview.callAsync("requestReview");
		return;
	}
	const url = storeUrl();
	if (!url) {
		console.warn(
			"StoreReview.requestReview(): Couldn't link to store, set the store URL for this platform in `sveltynx.config.js`",
		);
		return;
	}
	if (!(await openUrl(url))) {
		console.warn(`StoreReview.requestReview(): Can't open store url: ${url}`);
	}
}

let url: string | null | undefined;

/**
 * The app’s store address from `sveltynx.config.js`. Use `android.playStoreUrl`, `ios.appStoreUrl`,
 * or `macos.appStoreUrl`. Returns `null` when the app has no configured store address.
 */
export function storeUrl(): string | null {
	if (url === undefined) {
		url = storeReview.isAvailable ? (storeReview.call<string | null>("storeUrl") ?? null) : null;
	}
	return url;
}

/** Whether `requestReview` can do something. */
export async function hasAction(): Promise<boolean> {
	return !!storeUrl() || (await isAvailableAsync());
}
