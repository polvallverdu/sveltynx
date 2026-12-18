import View from "./native/WebView.svelte";
import type { WebViewComponent } from "./types.js";

export * from "./types.js";

/** Shows a web page in the app. Give it a size, for example with `flex-1`. */
export const WebView = View as unknown as WebViewComponent;
export default WebView;
