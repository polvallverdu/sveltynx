import type { NativeError } from "sveltynx/module";

/** How a page or a login ended. */
export const WebBrowserResultType = {
	/** The user closed the browser. */
	CANCEL: "cancel",
	/** The app closed it. */
	DISMISS: "dismiss",
	/** The browser is open. Android and a website do not tell when the user closes it. */
	OPENED: "opened",
	/** A login is still open, and there can be only one. */
	LOCKED: "locked",
} as const;
export type WebBrowserResultType = (typeof WebBrowserResultType)[keyof typeof WebBrowserResultType];

export interface WebBrowserResult {
	type: WebBrowserResultType;
}

/** `url` is the address that the browser came back to, with what the other side added to it. */
export interface WebBrowserRedirectResult {
	type: "success";
	url: string;
}

export type WebBrowserAuthSessionResult = WebBrowserRedirectResult | WebBrowserResult;

/** How the page comes up on an iPhone. */
export const WebBrowserPresentationStyle = {
	FULL_SCREEN: "fullScreen",
	PAGE_SHEET: "pageSheet",
	FORM_SHEET: "formSheet",
	CURRENT_CONTEXT: "currentContext",
	OVER_FULL_SCREEN: "overFullScreen",
	OVER_CURRENT_CONTEXT: "overCurrentContext",
	POPOVER: "popover",
	AUTOMATIC: "automatic",
} as const;
export type WebBrowserPresentationStyle =
	(typeof WebBrowserPresentationStyle)[keyof typeof WebBrowserPresentationStyle];

export type WebBrowserWindowFeatures = Record<string, number | boolean | string>;

export interface WebBrowserOpenOptions {
	/** The color of the bar, as `#RRGGBB`. */
	toolbarColor?: string;
	/** Hides the bar while the user scrolls. */
	enableBarCollapsing?: boolean;
	/** Android: the browser to use, one of `getCustomTabsSupportingBrowsersAsync`. */
	browserPackage?: string;
	/** Android: the color of the second bar, as `#RRGGBB`. */
	secondaryToolbarColor?: string;
	/** Android: shows the title of the page in the bar. */
	showTitle?: boolean;
	/** Android: adds "Share" to the menu. */
	enableDefaultShareMenuItem?: boolean;
	/** Android: shows the page next to the app in the list of recent apps. It is not there by default. */
	showInRecents?: boolean;
	/** Android: `false` opens the page in the app's own task, where a tap on the app's icon closes it. */
	createTask?: boolean;
	/** Android: `false` opens the browser without the app's help, so `dismissBrowser` cannot close it. */
	useProxyActivity?: boolean;
	/** iOS: the color of the buttons, as `#RRGGBB`. */
	controlsColor?: string;
	/** iOS: what the button that closes the page says. */
	dismissButtonStyle?: "done" | "close" | "cancel";
	/** iOS: opens the page in Safari's Reader, if it can. */
	readerMode?: boolean;
	/** iOS: how the page comes up. `overFullScreen` without it. */
	presentationStyle?: WebBrowserPresentationStyle;
	/** Web: the name of the new window. */
	windowName?: string;
	/** Web: the `features` of `window.open`. */
	windowFeatures?: string | WebBrowserWindowFeatures;
}

export interface AuthSessionOpenOptions extends WebBrowserOpenOptions {
	/**
	 * Asks for a window that does not know who the user is in their browser, and forgets it after. Not every
	 * browser on Android can, and a website cannot.
	 */
	preferEphemeralSession?: boolean;
	/** iOS 17.4: headers for the first request. Elsewhere it fails, as no browser takes them. */
	additionalHeaderFields?: Record<string, string>;
}

export interface WebBrowserCompleteAuthSessionOptions {
	/** Takes any page as the one to come back to. */
	skipRedirectCheck?: boolean;
}
export interface WebBrowserCompleteAuthSessionResult {
	type: "success" | "failed";
	/** Why, for you and not for the user. */
	message: string;
}

export interface WebBrowserCustomTabsResults {
	/** What Android opens links with, if it has Custom Tabs or not. */
	defaultBrowserPackage?: string;
	/** What `openBrowserAsync` uses. */
	preferredBrowserPackage?: string;
	browserPackages: string[];
	servicePackages: string[];
}
export interface ServiceActionResult {
	servicePackage?: string;
}
export type WebBrowserWarmUpResult = ServiceActionResult;
export type WebBrowserMayInitWithUrlResult = ServiceActionResult;
export type WebBrowserCoolDownResult = ServiceActionResult;

/** What the functions fail with. `code` is `ERR_NO_BROWSER` or `ERR_WEB_BROWSER_BLOCKED`, for example. */
export type WebBrowserError = NativeError;
