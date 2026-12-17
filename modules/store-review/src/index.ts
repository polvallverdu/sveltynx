import { openUrl } from "sveltynx/device";
import { nativeModule } from "sveltynx/module";

const storeReview = nativeModule("StoreReview");

/** Whether the phone can show the store's rating screen: the Play Store has to be there. */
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
			"StoreReview.requestReview(): Couldn't link to store, please make sure the `android.playStoreUrl` & `ios.appStoreUrl` fields are filled out in your `sveltynx.config.js`",
		);
		return;
	}
	if (!(await openUrl(url))) {
		console.warn(`StoreReview.requestReview(): Can't open store url: ${url}`);
	}
}

let url: string | null | undefined;

/**
 * The address of the app in the store: `android.playStoreUrl` or `ios.appStoreUrl` of
 * `sveltynx.config.js`, where Expo has them in `app.json`. `null` when there is none.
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
