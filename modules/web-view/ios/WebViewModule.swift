import Sveltynx
import UIKit

/// What `<WebView>` does with `bind:this`. Each call takes the element's number first.
final class WebViewModule: NativeModule {
	override func define() {
		on("goBack") { $0.goBack() }
		on("goForward") { $0.goForward() }
		on("reload") { $0.reload() }
		on("stopLoading") { $0.stopLoading() }
		on("requestFocus") { $0.focus() }
		on("clearHistory") { $0.clearHistory() }
		on("clearCache") { host, args in host.clearCache(try args.bool(1)) }
		on("injectJavaScript") { host, args in host.inject(try args.string(1)) }
		// The answer of `onshouldstartloadwithrequest`.
		on("decide") { host, args in host.decide(try args.int(1), try args.bool(2)) }
	}

	private func on(_ name: String, _ body: @escaping @MainActor (WebHost) -> Void) {
		on(name) { host, _ in body(host) }
	}

	private func on(_ name: String, _ body: @escaping @MainActor (WebHost, Args) throws -> Void) {
		function(name) { [weak self] args in
			try MainActor.assumeIsolated {
				guard let self else { return nil }
				let element: WebViewElement = try self.element(try args.int(0))
				try body(element.view(), args)
				return nil
			}
		}
	}
}
