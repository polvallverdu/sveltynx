import Sveltynx
import UIKit
import WebKit

/// What a page gets to talk to the app, as in React Native.
private let bridgeName = "ReactNativeWebView"
/// The origin of an `html` source without a `baseUrl`. Nothing on the network answers it.
private let privateOrigin = "https://web-view.invalid"
private let originPattern = "^[A-Za-z][A-Za-z0-9+\\-.]*:(//)?[^/?#]*"

/// WebKit keeps its message handler, so the handler must not keep the view.
private final class WeakHandler: NSObject, WKScriptMessageHandler {
	weak var host: WebHost?
	init(_ host: WebHost) { self.host = host }

	func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
		host?.received(message)
	}
}

/// The view of `<WebView>`. Lynx sets its props one by one, so it updates once after them.
final class WebHost: UIView, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
	var send: (String, [String: Any]) -> Void = { _, _ in }
	var source: String?
	var settings: [String: Any] = [:]
	var listens: Set<String> = []

	private var web: WKWebView?
	private var made: String?
	private var loadedSource: String?
	private var scripts: String?
	private var isUpdateQueued = false
	private var isOwnLoad = false
	private var hasFailed = false
	private var loadGeneration = 0
	private var questions: [Int: (WKNavigationActionPolicy) -> Void] = [:]
	private var nextQuestion = 0
	private var watchers: [NSKeyValueObservation] = []
	private var downloads: [ObjectIdentifier: (url: URL, file: URL)] = [:]

	private func flag(_ name: String, _ fallback: Bool) -> Bool { settings[name] as? Bool ?? fallback }
	private func text(_ name: String) -> String? { settings[name] as? String }
	private var sharesCookies: Bool { flag("sharedCookiesEnabled", false) && !flag("incognito", false) }
	private var origins: [String] { settings["origins"] as? [String] ?? [] }
	private var whitelist: [NSRegularExpression] {
		(settings["whitelist"] as? [String] ?? []).compactMap { try? NSRegularExpression(pattern: $0) }
	}

	func needsUpdate() {
		guard !isUpdateQueued else { return }
		isUpdateQueued = true
		DispatchQueue.main.async { [weak self] in
			self?.isUpdateQueued = false
			self?.update()
		}
	}

	private func update() {
		// These are fixed when WebKit makes the view, so a change makes it again.
		let kind = [
			flag("incognito", false), flag("allowsInlineMediaPlayback", false),
			flag("mediaPlaybackRequiresUserAction", true),
		].map { $0 ? "1" : "0" }.joined() + (text("applicationNameForUserAgent") ?? "")
		if web == nil || kind != made {
			close()
			create()
			made = kind
		}
		guard let web else { return }
		web.customUserAgent = text("userAgent")
		web.allowsBackForwardNavigationGestures = flag("allowsBackForwardNavigationGestures", false)
		web.scrollView.isScrollEnabled = flag("scrollEnabled", true)
		web.configuration.defaultWebpagePreferences.allowsContentJavaScript = flag("javaScriptEnabled", true)
		if #available(iOS 16.4, *) {
			web.isInspectable = settings["webviewDebuggingEnabled"] as? Bool ?? _isDebugAssertConfiguration()
		}
		addScripts(web)
		if source != loadedSource { load(web) }
	}

	private func create() {
		let configuration = WKWebViewConfiguration()
		configuration.websiteDataStore = flag("incognito", false) ? .nonPersistent() : .default()
		configuration.allowsInlineMediaPlayback = flag("allowsInlineMediaPlayback", false)
		configuration.mediaTypesRequiringUserActionForPlayback =
			flag("mediaPlaybackRequiresUserAction", true) ? .all : []
		configuration.applicationNameForUserAgent = text("applicationNameForUserAgent")
		configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
		configuration.userContentController.add(WeakHandler(self), name: bridgeName)
		let web = WKWebView(frame: bounds, configuration: configuration)
		web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		web.navigationDelegate = self
		web.uiDelegate = self
		web.isOpaque = false
		addSubview(web)
		self.web = web
		scripts = nil
		loadedSource = nil
		watchers = [
			web.observe(\.estimatedProgress) { [weak self] web, _ in
				guard let self, self.listens.contains("loadprogress") else { return }
				self.send("loadprogress", self.state().merging(["progress": web.estimatedProgress]) { $1 })
			},
			web.observe(\.title) { [weak self] _, _ in self?.sayState() },
			web.observe(\.canGoBack) { [weak self] _, _ in self?.sayState() },
			web.observe(\.canGoForward) { [weak self] _, _ in self?.sayState() },
		]
	}

	/// The bridge and the early script exist only in pages of the trusted origins.
	private func addScripts(_ web: WKWebView) {
		let trusted = (try? JSONSerialization.data(withJSONObject: origins)).flatMap { String(data: $0, encoding: .utf8) } ?? "[]"
		let early = text("injectedJavaScriptBeforeContentLoaded") ?? ""
		let key = "\(trusted)\n\(listens.contains("message"))\n\(early)"
		guard key != scripts else { return }
		scripts = key
		let controller = web.configuration.userContentController
		controller.removeAllUserScripts()
		var code = "if (\(trusted).indexOf(location.origin) >= 0) {\n"
		if listens.contains("message") {
			code += """
				window.\(bridgeName) = { postMessage: function (data) { \
				window.webkit.messageHandlers.\(bridgeName).postMessage(String(data)); } };

				"""
		}
		code += "\(early)\n}"
		controller.addUserScript(WKUserScript(source: code, injectionTime: .atDocumentStart, forMainFrameOnly: true))
	}

	private func load(_ web: WKWebView) {
		loadedSource = source
		loadGeneration += 1
		guard let data = source?.data(using: .utf8),
			let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
		else { return }
		hasFailed = false
		if let html = json["html"] as? String {
			let base = (json["baseUrl"] as? String).flatMap(URL.init(string:)) ?? URL(string: privateOrigin)
			isOwnLoad = true
			web.loadHTMLString(html, baseURL: base)
			return
		}
		guard let address = json["uri"] as? String, let url = URL(string: address) else { return }
		if url.isFileURL {
			guard let folder = text("allowingReadAccessToURL").flatMap(URL.init(string:)) else {
				fail(-1, "The view opens no files unless allowingReadAccessToURL names their folder: \(address)")
				return
			}
			isOwnLoad = true
			web.loadFileURL(url, allowingReadAccessTo: folder)
			return
		}
		var request = URLRequest(url: url)
		if !flag("cacheEnabled", true) { request.cachePolicy = .reloadIgnoringLocalCacheData }
		for (name, value) in json["headers"] as? [String: String] ?? [:] {
			request.setValue(value, forHTTPHeaderField: name)
		}
		if (json["method"] as? String)?.uppercased() == "POST" {
			request.httpMethod = "POST"
			request.httpBody = (json["body"] as? String)?.data(using: .utf8)
		}
		let generation = loadGeneration
		let open = { [weak self, weak web] in
			guard let self, let web, self.web === web, self.loadGeneration == generation else { return }
			self.isOwnLoad = true
			web.load(request)
		}
		if sharesCookies {
			shareCookiesIn(url, store: web.configuration.websiteDataStore.httpCookieStore, then: open)
		} else {
			open()
		}
	}

	/// The app's `fetch` cookies of the site go into the page's.
	private func shareCookiesIn(_ url: URL, store: WKHTTPCookieStore, then: @escaping () -> Void) {
		let pairs = AppCookies.header(for: url)?.components(separatedBy: "; ") ?? []
		let cookies = pairs.compactMap { pair -> HTTPCookie? in
			let parts = pair.split(separator: "=", maxSplits: 1).map(String.init)
			guard parts.count == 2, let host = url.host else { return nil }
			return HTTPCookie(properties: [.name: parts[0], .value: parts[1], .domain: host, .path: "/"])
		}
		let group = DispatchGroup()
		for cookie in cookies {
			group.enter()
			store.setCookie(cookie) { group.leave() }
		}
		group.notify(queue: .main, execute: then)
	}

	/// And back, as `Set-Cookie` of an answer from that site.
	private func shareCookiesOut(_ url: URL, store: WKHTTPCookieStore) {
		guard let host = url.host else { return }
		store.getAllCookies { cookies in
			let mine = cookies.filter { host == $0.domain || host.hasSuffix(".\($0.domain.trimmingCharacters(in: CharacterSet(charactersIn: ".")))") }
			let headers = HTTPCookie.requestHeaderFields(with: mine)
			guard !mine.isEmpty, headers["Cookie"] != nil else { return }
			let setCookies = mine.map { "\($0.name)=\($0.value); Path=\($0.path)" }
			var fields: [String: String] = [:]
			// Foundation reads several cookies from one header, joined with commas.
			fields["Set-Cookie"] = setCookies.joined(separator: ", ")
			if let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: fields) {
				AppCookies.keep(response, for: url)
			}
		}
	}

	private func originOf(_ url: URL?) -> String? {
		guard let url, let scheme = url.scheme, scheme == "http" || scheme == "https", let host = url.host else { return nil }
		return url.port.map { "\(scheme)://\(host):\($0)" } ?? "\(scheme)://\(host)"
	}

	private var isTrusted: Bool { originOf(web?.url).map(origins.contains) ?? false }

	private func passes(_ url: URL) -> Bool {
		let address = url.absoluteString
		guard let range = address.range(of: originPattern, options: .regularExpression) else { return false }
		let origin = String(address[range])
		let whole = NSRange(origin.startIndex..., in: origin)
		return whitelist.contains { $0.firstMatch(in: origin, range: whole)?.range == whole }
	}

	private func state(_ url: URL? = nil) -> [String: Any] {
		[
			"url": (url ?? web?.url)?.absoluteString ?? "",
			"title": web?.title ?? "",
			"loading": web?.isLoading ?? false,
			"canGoBack": web?.canGoBack ?? false,
			"canGoForward": web?.canGoForward ?? false,
		]
	}

	private func sayState() { send("navigationstatechange", state()) }

	private func fail(_ code: Int, _ description: String, domain: String? = nil, url: URL? = nil) {
		hasFailed = true
		var detail = state(url)
		detail["code"] = code
		detail["description"] = description
		if let domain { detail["domain"] = domain }
		send("error", detail)
		send("loadend", detail)
	}

	/// Gives an address the page may not open to the phone, but never one of the app's own links.
	private func openOutside(_ url: URL) {
		let own = (Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]] ?? [])
			.flatMap { $0["CFBundleURLSchemes"] as? [String] ?? [] }
		if let scheme = url.scheme?.lowercased(), own.map({ $0.lowercased() }).contains(scheme) { return }
		UIApplication.shared.open(url)
	}

	func received(_ message: WKScriptMessage) {
		// Only the top frame of a trusted origin may talk, whatever its scripts do.
		let origin = message.frameInfo.securityOrigin
		let from = origin.port == 0 ? "\(origin.protocol)://\(origin.host)" : "\(origin.protocol)://\(origin.host):\(origin.port)"
		guard message.frameInfo.isMainFrame, origins.contains(from), listens.contains("message") else { return }
		send("message", state().merging(["data": "\(message.body)"]) { $1 })
	}

	func decide(_ key: Int, _ allow: Bool) {
		questions.removeValue(forKey: key)?(allow ? .allow : .cancel)
	}

	func goBack() { web?.goBack() }
	func goForward() { web?.goForward() }
	func reload() { web?.reload() }
	func stopLoading() { web?.stopLoading() }
	func focus() { web?.becomeFirstResponder() }
	func clearHistory() {}

	func clearCache(_ includeDiskFiles: Bool) {
		let kinds: Set<String> = includeDiskFiles
			? [WKWebsiteDataTypeMemoryCache, WKWebsiteDataTypeDiskCache] : [WKWebsiteDataTypeMemoryCache]
		web?.configuration.websiteDataStore.removeData(ofTypes: kinds, modifiedSince: .distantPast) {}
	}

	/// Runs in the page only if it is of a trusted origin.
	func inject(_ script: String) {
		if isTrusted { web?.evaluateJavaScript(script) }
	}

	func close() {
		for (_, answer) in questions { answer(.cancel) }
		questions = [:]
		watchers = []
		web?.configuration.userContentController.removeScriptMessageHandler(forName: bridgeName)
		web?.stopLoading()
		web?.removeFromSuperview()
		web = nil
	}

	deinit {
		MainActor.assumeIsolated { close() }
	}

	// MARK: Navigation

	func webView(
		_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
		decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
	) {
		guard let url = action.request.url, action.targetFrame?.isMainFrame != false else {
			return decisionHandler(.allow)
		}
		// A nil target frame is a new window and is handled by WKUIDelegate.
		if action.targetFrame == nil { return decisionHandler(.allow) }
		let isOwn = isOwnLoad
		isOwnLoad = false
		if url.absoluteString == "about:blank" || url.absoluteString.hasPrefix("about:srcdoc")
			|| (isOwn && url.isFileURL)
		{
			return decisionHandler(.allow)
		}
		if !passes(url) {
			openOutside(url)
			return decisionHandler(.cancel)
		}
		// As on Android, what the app itself loads, and going back and forward, are not asked about.
		guard listens.contains("shouldstart"), !isOwn, action.navigationType != .backForward,
			action.navigationType != .reload
		else { return decisionHandler(.allow) }
		nextQuestion += 1
		questions[nextQuestion] = decisionHandler
		let types: [WKNavigationType: String] = [
			.linkActivated: "click", .formSubmitted: "formsubmit", .backForward: "backforward",
			.reload: "reload", .formResubmitted: "formresubmit",
		]
		send(
			"shouldstart",
			state(url).merging([
				"key": nextQuestion, "isTopFrame": true, "navigationType": types[action.navigationType] ?? "other",
				"mainDocumentURL": action.request.mainDocumentURL?.absoluteString ?? "",
			]) { $1 })
	}

	func webView(
		_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
		decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
	) {
		let http = response.response as? HTTPURLResponse
		if response.isForMainFrame, let http, http.statusCode >= 400 {
			send(
				"httperror",
				state(http.url).merging([
					"statusCode": http.statusCode,
					"description": HTTPURLResponse.localizedString(forStatusCode: http.statusCode),
				]) { $1 })
		}
		let isAttachment = (http?.value(forHTTPHeaderField: "Content-Disposition") ?? "").lowercased().hasPrefix("attachment")
		guard response.isForMainFrame, isAttachment || !response.canShowMIMEType, let url = response.response.url else {
			return decisionHandler(.allow)
		}
		if listens.contains("filedownload") {
			send("filedownload", ["downloadUrl": url.absoluteString, "mimeType": response.response.mimeType ?? ""])
			return decisionHandler(.cancel)
		}
		decisionHandler(.download)
	}

	func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
		download.delegate = self
	}

	func download(
		_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
		completionHandler: @escaping (URL?) -> Void
	) {
		let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
		try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
		let file = folder.appendingPathComponent(suggestedFilename)
		downloads[ObjectIdentifier(download)] = (response.url ?? file, file)
		completionHandler(file)
	}

	/// The user keeps the file where they want, with the share sheet.
	func downloadDidFinish(_ download: WKDownload) {
		guard let (_, file) = downloads.removeValue(forKey: ObjectIdentifier(download)) else { return }
		var top = window?.rootViewController
		while let next = top?.presentedViewController { top = next }
		let sheet = UIActivityViewController(activityItems: [file], applicationActivities: nil)
		sheet.popoverPresentationController?.sourceView = self
		sheet.popoverPresentationController?.sourceRect = bounds
		top?.present(sheet, animated: true)
	}

	func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
		downloads.removeValue(forKey: ObjectIdentifier(download))
	}

	func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
		loadGeneration += 1
		hasFailed = false
		send("loadstart", state())
		sayState()
	}

	func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
		if sharesCookies, let url = webView.url {
			shareCookiesOut(url, store: webView.configuration.websiteDataStore.httpCookieStore)
		}
		guard !hasFailed else { return }
		if isTrusted, let script = text("injectedJavaScript") { webView.evaluateJavaScript(script) }
		// The title property can still be empty until WebKit delivers its next update.
		let generation = loadGeneration
		webView.evaluateJavaScript("document.title", in: nil, in: .defaultClient) { [weak self, weak webView] result in
			guard let self, let webView, self.web === webView,
				self.loadGeneration == generation, !self.hasFailed
			else { return }
			var detail = self.state()
			if let title = try? result.get() as? String { detail["title"] = title }
			self.send("load", detail)
			self.send("loadend", detail)
			self.send("navigationstatechange", detail)
		}
	}

	func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
		failed(error)
	}

	func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
		failed(error)
	}

	private func failed(_ error: Error) {
		let error = error as NSError
		// A navigation that was stopped, or turned into a download, did not fail.
		if error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled { return }
		if error.domain == "WebKitErrorDomain" && error.code == 102 { return }
		let url = (error.userInfo[NSURLErrorFailingURLErrorKey] as? URL)
		fail(error.code, error.localizedDescription, domain: error.domain, url: url)
	}

	func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
		send("contentprocessdidterminate", state())
		webView.reload()
	}

	// MARK: Windows and permissions

	func webView(
		_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
		for action: WKNavigationAction, windowFeatures: WKWindowFeatures
	) -> WKWebView? {
		guard let url = action.request.url else { return nil }
		if !flag("setSupportMultipleWindows", true) {
			webView.load(action.request)
		} else if listens.contains("openwindow") {
			send("openwindow", ["targetUrl": url.absoluteString])
		} else if url.scheme == "http" || url.scheme == "https" {
			UIApplication.shared.open(url)
		}
		return nil
	}

	@available(iOS 15.0, *)
	func webView(
		_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
		initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
		decisionHandler: @escaping (WKPermissionDecision) -> Void
	) {
		decisionHandler(.deny)
	}
}
