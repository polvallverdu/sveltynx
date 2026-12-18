package dev.sveltynx.webview

import dev.sveltynx.Module

/** What `<WebView>` does with `bind:this`. Each call takes the element's number first. */
class WebViewModule : Module() {
	private fun view(id: Int) = element<WebViewElement>(id).view

	init {
		function("goBack") { view(it.int(0)).goBack() }
		function("goForward") { view(it.int(0)).goForward() }
		function("reload") { view(it.int(0)).reload() }
		function("stopLoading") { view(it.int(0)).stopLoading() }
		function("requestFocus") { view(it.int(0)).requestWebFocus() }
		function("clearCache") { view(it.int(0)).clearCache(it.boolean(1)) }
		function("clearHistory") { view(it.int(0)).clearHistory() }
		function("injectJavaScript") { view(it.int(0)).inject(it.string(1)) }
		/** The answer of `onshouldstartloadwithrequest`. */
		function("decide") { view(it.int(0)).decide(it.int(1), it.boolean(2)) }
	}
}
