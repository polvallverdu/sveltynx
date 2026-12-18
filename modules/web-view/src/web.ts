import type { WebViewComponent, WebView as WebViewInstance } from "./types.js";
import View from "./web/WebView.svelte";

export * from "./types.js";

/** Shows a web page in an `<iframe>`. Give it a size, for example with `flex-1`. */
export const WebView = View as unknown as WebViewComponent;
/** What `bind:this` gives. */
export type WebView = WebViewInstance;
export default WebView;
