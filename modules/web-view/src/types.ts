import type { Component, Snippet } from "svelte";

/** A page by its address. */
export interface WebViewSourceUri {
	uri: string;
	/** Sent with the first request only, as in React Native. */
	headers?: Record<string, string>;
	/** `GET` unless it says `POST`, which then sends `body`. */
	method?: "GET" | "POST";
	body?: string;
}

/** A page from a string. */
export interface WebViewSourceHtml {
	html: string;
	/**
	 * Where its relative addresses point, and its origin. Without one it has a private origin,
	 * `https://web-view.invalid`, so it can talk to the app and to nothing else.
	 */
	baseUrl?: string;
}

export type WebViewSource = WebViewSourceUri | WebViewSourceHtml;

/** What the events tell about the page. */
export interface WebViewNativeEvent {
	url: string;
	title: string;
	loading: boolean;
	canGoBack: boolean;
	canGoForward: boolean;
}

export interface WebViewNavigation extends WebViewNativeEvent {
	navigationType?: "click" | "formsubmit" | "backforward" | "reload" | "formresubmit" | "other";
	mainDocumentURL?: string;
}

/** What `onshouldstartloadwithrequest` is asked about. */
export interface ShouldStartLoadRequest extends WebViewNavigation {
	isTopFrame: boolean;
}

export interface WebViewMessage extends WebViewNativeEvent {
	/** What the page gave `window.ReactNativeWebView.postMessage`. */
	data: string;
}

export interface WebViewError extends WebViewNativeEvent {
	/** The platform's own number. */
	code: number;
	description: string;
	/** iOS: the error's domain, such as `NSURLErrorDomain`. */
	domain?: string;
}

export interface WebViewHttpError extends WebViewNativeEvent {
	statusCode: number;
	description: string;
}

export interface WebViewProgress extends WebViewNativeEvent {
	/** From 0 to 1. */
	progress: number;
}

export interface FileDownload {
	downloadUrl: string;
	/** Android: what the server said the file is. */
	mimeType?: string;
	/** iOS: where the file was put, when the view downloaded it. */
	uri?: string;
}

export interface WebViewOpenWindow {
	targetUrl: string;
}

export interface WebViewRenderProcessGone {
	didCrash: boolean;
}

/** React Native's events have their values in `nativeEvent`, and so do these. */
export interface WebViewEvent<Detail> {
	nativeEvent: Detail;
}

export type WebViewNavigationEvent = WebViewEvent<WebViewNavigation>;
export type WebViewMessageEvent = WebViewEvent<WebViewMessage>;
export type WebViewErrorEvent = WebViewEvent<WebViewError>;
export type WebViewHttpErrorEvent = WebViewEvent<WebViewHttpError>;
export type WebViewProgressEvent = WebViewEvent<WebViewProgress>;
export type FileDownloadEvent = WebViewEvent<FileDownload>;
export type WebViewOpenWindowEvent = WebViewEvent<WebViewOpenWindow>;
export type WebViewRenderProcessGoneEvent = WebViewEvent<WebViewRenderProcessGone>;
export type WebViewTerminatedEvent = WebViewEvent<WebViewNativeEvent>;

export interface WebViewProps {
	source?: WebViewSource;
	class?: string;
	style?: string;
	/** Runs in the page when it has loaded, if it is of the origin the view loaded. */
	injectedJavaScript?: string;
	/** Runs before the page's own scripts, on the same terms. */
	injectedJavaScriptBeforeContentLoaded?: string;
	/**
	 * The addresses the view opens itself. Any other is given to the phone, which opens `tel:` and
	 * `mailto:` and other apps' links. Default `["http://*", "https://*", "about:*"]`.
	 */
	originWhitelist?: string[];
	/** More origins that may send messages and get injected scripts, such as `https://example.com`. */
	messagingOrigins?: string[];
	javaScriptEnabled?: boolean;
	domStorageEnabled?: boolean;
	/** Keeps no cookies, storage or cache after the view is gone. */
	incognito?: boolean;
	/** Shares the cookies of the app's `fetch` with the page's site, both ways. */
	sharedCookiesEnabled?: boolean;
	/** Android. */
	thirdPartyCookiesEnabled?: boolean;
	cacheEnabled?: boolean;
	userAgent?: string;
	/** Added to the end of the system's user agent. */
	applicationNameForUserAgent?: string;
	/** Android: lets `file://` pages be opened. False by default; on iOS see `allowingReadAccessToURL`. */
	allowFileAccess?: boolean;
	/** iOS: the folder that a `file://` page may read. Without it no file opens. */
	allowingReadAccessToURL?: string;
	/** iOS: swiping from the edge goes back and forward. */
	allowsBackForwardNavigationGestures?: boolean;
	/** Links to a new window go to `onopenwindow`, or to the browser. Default true. */
	setSupportMultipleWindows?: boolean;
	/** Android: pinch to zoom. Default true. */
	setBuiltInZoomControls?: boolean;
	/** Android: the old + and - buttons. Default false. */
	setDisplayZoomControls?: boolean;
	/** Android: text size in percent. */
	textZoom?: number;
	/** Android: a page without a viewport is shown whole. Default true. */
	scalesPageToFit?: boolean;
	scrollEnabled?: boolean;
	/** Android: a page that can scroll takes the drag from the page around it. Default true. */
	nestedScrollEnabled?: boolean;
	mediaPlaybackRequiresUserAction?: boolean;
	/** iOS: videos play in the page instead of full screen. */
	allowsInlineMediaPlayback?: boolean;
	/** Chrome's and Safari's tools can look in. Default: in debug builds only. */
	webviewDebuggingEnabled?: boolean;
	onloadstart?(event: WebViewNavigationEvent): void;
	onload?(event: WebViewNavigationEvent): void;
	onloadend?(event: WebViewNavigationEvent | WebViewErrorEvent): void;
	onloadprogress?(event: WebViewProgressEvent): void;
	onerror?(event: WebViewErrorEvent): void;
	onhttperror?(event: WebViewHttpErrorEvent): void;
	onmessage?(event: WebViewMessageEvent): void;
	onnavigationstatechange?(navigation: WebViewNavigation): void;
	/**
	 * Says whether the view may open an address of its top frame. On Android it is asked about `GET`
	 * navigations, which are stopped and started again on `true`. It is not called on the web.
	 */
	onshouldstartloadwithrequest?(request: ShouldStartLoadRequest): boolean | Promise<boolean>;
	/** Without it Android hands the file to the system's downloads and iOS offers to keep it. */
	onfiledownload?(event: FileDownloadEvent): void;
	/** Without it a new window opens in the browser. */
	onopenwindow?(event: WebViewOpenWindowEvent): void;
	/** iOS: the page's process ended. The view loads it again. */
	oncontentprocessdidterminate?(event: WebViewTerminatedEvent): void;
	/** Android: the page's process ended. The view loads it again. */
	onrenderprocessgone?(event: WebViewRenderProcessGoneEvent): void;
	/** Shown over the view while the first page loads, if given. */
	loading?: Snippet;
	/** Shown over the view when a page could not load. */
	error?: Snippet<[WebViewError]>;
}

/** What `bind:this` gives. */
export interface WebView {
	goBack(): void;
	goForward(): void;
	reload(): void;
	stopLoading(): void;
	/** Reaches the page as a `message` event on `window`, if it is of an origin that may have it. */
	postMessage(data: string): void;
	/** Runs in the page, if it is of an origin that may have it. */
	injectJavaScript(script: string): void;
	requestFocus(): void;
	clearCache(includeDiskFiles: boolean): void;
	clearHistory(): void;
}

export type WebViewComponent = Component<WebViewProps, WebView>;
