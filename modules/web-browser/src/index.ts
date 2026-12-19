import { device } from "sveltynx/device";
import { reportError } from "sveltynx/internal/shell";
import { nativeModule } from "sveltynx/module";
import type {
	AuthSessionOpenOptions,
	ServiceActionResult,
	WebBrowserAuthSessionResult,
	WebBrowserCompleteAuthSessionOptions,
	WebBrowserCompleteAuthSessionResult,
	WebBrowserCustomTabsResults,
	WebBrowserOpenOptions,
	WebBrowserResult,
} from "./types.js";

export * from "./types.js";

const browser = nativeModule("WebBrowser");

/** Shows a web page over the app. On Android it answers as soon as the page is open. */
export const openBrowserAsync = (
	url: string,
	options: WebBrowserOpenOptions = {},
): Promise<WebBrowserResult> => browser.callAsync("openBrowser", url, { ...options });

/** Closes the page of `openBrowserAsync`. */
export async function dismissBrowser(): Promise<{ type: "dismiss" }> {
	if (device.platform === "desktop") await browser.callAsync("dismissBrowser");
	else browser.call("dismissBrowser");
	return { type: "dismiss" };
}

/**
 * Opens a login and waits until the browser comes back to `redirectUrl`, which has the app's scheme. It
 * answers with that address. Check its `state`, as `AuthRequest` of `@sveltynx/auth-session` does.
 */
export async function openAuthSessionAsync(
	url: string,
	redirectUrl?: string | null,
	options: AuthSessionOpenOptions = {},
): Promise<WebBrowserAuthSessionResult> {
	return browser.callAsync("openAuthSession", url, redirectUrl, { ...options });
}

/** Closes the login. `openAuthSessionAsync` answers with `dismiss`. */
export function dismissAuthSession(): void {
	if (device.platform === "desktop")
		void browser.callAsync("dismissAuthSession").catch(reportError);
	else browser.call("dismissAuthSession");
}

/**
 * The answer to `openAuthSessionAsync` from before Android closed the app, which it does if it needs the
 * memory while the browser is open. Null if there is none. Ask for it when the app starts. If the login is
 * still open, it waits for its end.
 */
export const getPendingAuthSessionResultAsync = (): Promise<WebBrowserAuthSessionResult | null> =>
	browser.callAsync("pendingAuthSession");

/** For the page that a website's login comes back to. On a phone there is no such page. */
export function maybeCompleteAuthSession(
	_options?: WebBrowserCompleteAuthSessionOptions,
): WebBrowserCompleteAuthSessionResult {
	return { type: "failed", message: "Only a website needs this" };
}

/** The browsers of an Android phone that can show a page over the app. */
export const getCustomTabsSupportingBrowsersAsync = (): Promise<WebBrowserCustomTabsResults> =>
	browser.callAsync("browsers");

/** Starts the browser in the background, so that a page opens sooner. Only on Android. */
export const warmUpAsync = async (browserPackage?: string): Promise<ServiceActionResult> =>
	(await browser.callAsync<ServiceActionResult | null>("warmUp", browserPackage)) ?? {};

/** Tells the browser which page comes next, so that it can load it already. Only on Android. */
export const mayInitWithUrlAsync = async (
	url: string,
	browserPackage?: string,
): Promise<ServiceActionResult> =>
	(await browser.callAsync<ServiceActionResult | null>("mayInitWithUrl", url, browserPackage)) ??
	{};

/** Lets go of the browser that `warmUpAsync` started. */
export const coolDownAsync = async (browserPackage?: string): Promise<ServiceActionResult> =>
	device.platform === "desktop"
		? ((await browser.callAsync<ServiceActionResult | null>("coolDown", browserPackage)) ?? {})
		: (browser.call<ServiceActionResult | null>("coolDown", browserPackage) ?? {});
