import { NativeError } from "sveltynx/module";
import { features, isAnswer, type Session } from "./popup.js";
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

const NAME = "sveltynx:auth-session";
/** A login that takes longer was given up. */
const LIFE = 60 * 60 * 1000;

/** Ends the login of this page, if one is open. */
let end: ((result: WebBrowserAuthSessionResult) => void) | undefined;

function inBrowser(name: string) {
	if (typeof window === "undefined") {
		throw new NativeError("ERR_UNAVAILABLE", `${name} works in the browser, not on the server`);
	}
	return window;
}

/** Opens a page in a small window of its own. */
export async function openBrowserAsync(
	url: string,
	options: WebBrowserOpenOptions = {},
): Promise<WebBrowserResult> {
	inBrowser("openBrowserAsync").open(url, options.windowName, features(options.windowFeatures));
	return { type: "opened" };
}

export async function dismissBrowser(): Promise<{ type: "dismiss" }> {
	throw new NativeError("ERR_UNAVAILABLE", "A website cannot close the page that it opened");
}

/**
 * Opens a login in a small window, and waits until it comes back to `redirectUrl`. That page is of this
 * website, and has to call `maybeCompleteAuthSession`. Call this right after a tap, with no `await` in
 * between, or the browser blocks the window.
 */
export async function openAuthSessionAsync(
	url: string,
	redirectUrl?: string | null,
	options: AuthSessionOpenOptions = {},
): Promise<WebBrowserAuthSessionResult> {
	const page = inBrowser("openAuthSessionAsync");
	if (options.additionalHeaderFields) {
		throw new NativeError("ERR_UNAVAILABLE", "A browser takes no headers for the page it opens");
	}
	const asked = new URL(url, location.href).searchParams;
	const session: Session = {
		redirect: redirectUrl ?? asked.get("redirect_uri") ?? location.origin + location.pathname,
		state: asked.get("state"),
		startedAt: Date.now(),
	};
	if (new URL(session.redirect, location.href).origin !== location.origin) {
		throw new NativeError(
			"ERR_INVALID_ARGUMENT",
			`The login has to come back to a page of ${location.origin}, and not to ${session.redirect}`,
		);
	}
	end?.({ type: "dismiss" });
	localStorage.setItem(NAME, JSON.stringify(session));
	const popup = page.open(url, options.windowName, features(options.windowFeatures));
	if (!popup) {
		localStorage.removeItem(NAME);
		throw new NativeError(
			"ERR_WEB_BROWSER_BLOCKED",
			"The browser blocked the window. It has to open right after a tap, with nothing to wait for in between",
		);
	}
	popup.focus();

	// Not `window.opener`: the login pages of Google and others cut the tie between the two windows.
	const channel = new BroadcastChannel(NAME);
	return new Promise((resolve) => {
		let closedFor = 0;
		// With the tie cut, the window also says that it is closed. If it really is, this page has the focus.
		const timer = setInterval(() => {
			closedFor = popup.closed && document.hasFocus() ? closedFor + 1 : 0;
			if (closedFor > 2) finish({ type: "cancel" });
		}, 300);
		const finish = (result: WebBrowserAuthSessionResult) => {
			clearInterval(timer);
			channel.close();
			localStorage.removeItem(NAME);
			end = undefined;
			popup.close();
			resolve(result);
		};
		end = finish;
		channel.onmessage = ({ data }) => {
			const { url: address } = data as { url?: string };
			if (!address) return;
			// The other window closes itself when it hears this.
			channel.postMessage({ heard: address });
			finish({ type: "success", url: address });
		};
	});
}

/** Closes the login. `openAuthSessionAsync` answers with `dismiss`. */
export function dismissAuthSession(): void {
	end?.({ type: "dismiss" });
}

/** Only a phone closes an app while its login is open. */
export const getPendingAuthSessionResultAsync =
	async (): Promise<WebBrowserAuthSessionResult | null> => null;

/**
 * Call it in the page that the login comes back to. If that page is in the window of
 * `openAuthSessionAsync`, it hands over its address and closes. Anywhere else it does nothing.
 */
export function maybeCompleteAuthSession({
	skipRedirectCheck = false,
}: WebBrowserCompleteAuthSessionOptions = {}): WebBrowserCompleteAuthSessionResult {
	const failed = (message: string) => ({ type: "failed", message }) as const;
	if (typeof window === "undefined") return failed("There is no window on the server");
	if (end) return failed("This is the window that waits for the login");
	const session: Session | null = JSON.parse(localStorage.getItem(NAME) ?? "null");
	if (!session || Date.now() - session.startedAt > LIFE) return failed("No login is open");
	if (!isAnswer(location.href, session, skipRedirectCheck)) {
		return failed(`The login has to come back to ${session.redirect}, and this is another page`);
	}
	const page = window;
	const channel = new BroadcastChannel(NAME);
	channel.onmessage = ({ data }) => {
		if ((data as { heard?: string }).heard !== location.href) return;
		channel.close();
		page.close();
	};
	channel.postMessage({ url: location.href });
	return { type: "success", message: "The login is over, and its window closes" };
}

/** Custom Tabs are of Android. */
export const getCustomTabsSupportingBrowsersAsync =
	async (): Promise<WebBrowserCustomTabsResults> => ({ browserPackages: [], servicePackages: [] });
export const warmUpAsync = async (_browserPackage?: string): Promise<ServiceActionResult> => ({});
export const mayInitWithUrlAsync = async (
	_url: string,
	_browserPackage?: string,
): Promise<ServiceActionResult> => ({});
export const coolDownAsync = async (_browserPackage?: string): Promise<ServiceActionResult> => ({});
