import type { WebViewProps, WebViewSource } from "./types.js";

export const DEFAULT_ORIGIN_WHITELIST = ["http://*", "https://*", "about:*"];

/** The origin of an `html` source without a `baseUrl`. Nothing on the network answers it. */
export const PRIVATE_ORIGIN = "https://web-view.invalid";

/** `scheme://host:port` of an address, or `about:` and the like. The phones use the same pattern. */
export const ORIGIN_PATTERN = "^[A-Za-z][A-Za-z0-9+\\-.]*:(//)?[^/?#]*";

export function originOfUrl(url: string): string {
	return new RegExp(ORIGIN_PATTERN).exec(url)?.[0] ?? "";
}

/** React Native's patterns, where `*` is anything, as regular expressions for the phones. */
export function whitelistPatterns(whitelist: readonly string[]): string[] {
	return whitelist.map(
		(pattern) => `^${pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*")}$`,
	);
}

export function passesWhitelist(url: string, whitelist: readonly string[]): boolean {
	const origin = originOfUrl(url);
	return whitelistPatterns(whitelist).some((pattern) => new RegExp(pattern).test(origin));
}

/** The origin of what the view loads, which alone may talk to the app. */
export function sourceOrigin(source: WebViewSource | undefined): string | null {
	if (!source) return null;
	if ("html" in source) return source.baseUrl ? normalOrigin(source.baseUrl) : PRIVATE_ORIGIN;
	return normalOrigin(source.uri);
}

/** Only http and https have origins that a phone can check. */
function normalOrigin(url: string): string | null {
	try {
		const { protocol, origin } = new URL(url);
		return protocol === "http:" || protocol === "https:" ? origin : null;
	} catch {
		return null;
	}
}

/** The origins that may talk to the app and get injected scripts. */
export function trustedOrigins(
	source: WebViewSource | undefined,
	more: readonly string[] = [],
): string[] {
	const origins = [sourceOrigin(source), ...more.map(normalOrigin)];
	return [...new Set(origins.filter((origin): origin is string => Boolean(origin)))];
}

/** What the phone takes in one prop, with React Native's defaults. */
export function settingsOf(props: WebViewProps) {
	return {
		whitelist: whitelistPatterns(props.originWhitelist ?? DEFAULT_ORIGIN_WHITELIST),
		origins: trustedOrigins(props.source, props.messagingOrigins),
		javaScriptEnabled: props.javaScriptEnabled ?? true,
		domStorageEnabled: props.domStorageEnabled ?? true,
		incognito: props.incognito ?? false,
		sharedCookiesEnabled: props.sharedCookiesEnabled ?? false,
		thirdPartyCookiesEnabled: props.thirdPartyCookiesEnabled ?? true,
		cacheEnabled: props.cacheEnabled ?? true,
		userAgent: props.userAgent ?? null,
		applicationNameForUserAgent: props.applicationNameForUserAgent ?? null,
		allowFileAccess: props.allowFileAccess ?? false,
		allowingReadAccessToURL: props.allowingReadAccessToURL ?? null,
		allowsBackForwardNavigationGestures: props.allowsBackForwardNavigationGestures ?? false,
		setSupportMultipleWindows: props.setSupportMultipleWindows ?? true,
		setBuiltInZoomControls: props.setBuiltInZoomControls ?? true,
		setDisplayZoomControls: props.setDisplayZoomControls ?? false,
		textZoom: props.textZoom ?? null,
		scalesPageToFit: props.scalesPageToFit ?? true,
		scrollEnabled: props.scrollEnabled ?? true,
		nestedScrollEnabled: props.nestedScrollEnabled ?? true,
		mediaPlaybackRequiresUserAction: props.mediaPlaybackRequiresUserAction ?? true,
		allowsInlineMediaPlayback: props.allowsInlineMediaPlayback ?? false,
		webviewDebuggingEnabled: props.webviewDebuggingEnabled ?? null,
		injectedJavaScript: props.injectedJavaScript ?? null,
		injectedJavaScriptBeforeContentLoaded: props.injectedJavaScriptBeforeContentLoaded ?? null,
	};
}

/** The events the phone has to send, as only those that somebody listens to cross. */
export function listenedEvents(props: WebViewProps): string {
	const events: [keyof WebViewProps, string][] = [
		["onloadprogress", "loadprogress"],
		["onmessage", "message"],
		["onshouldstartloadwithrequest", "shouldstart"],
		["onfiledownload", "filedownload"],
		["onopenwindow", "openwindow"],
	];
	return events
		.filter(([prop]) => props[prop])
		.map(([, event]) => event)
		.join(",");
}

/** What `postMessage` runs in the page: a `message` event, as in React Native. */
export const messageScript = (data: string) =>
	`window.dispatchEvent(new MessageEvent("message",{data:${JSON.stringify(String(data))}}));true;`;
