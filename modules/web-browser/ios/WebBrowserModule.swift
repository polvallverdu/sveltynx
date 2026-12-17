import AuthenticationServices
import SafariServices
import Sveltynx
import UIKit

public final class WebBrowserModule: NativeModule, SFSafariViewControllerDelegate,
	UIAdaptivePresentationControllerDelegate, ASWebAuthenticationPresentationContextProviding
{
	private typealias Result = [String: String]
	private static weak var active: WebBrowserModule?
	private var browser: SFSafariViewController?
	private var browserResult: CheckedContinuation<Result, Error>?
	private var session: ASWebAuthenticationSession?
	private var sessionID: UUID?
	private var authResult: CheckedContinuation<Result, Error>?
	private weak var anchor: UIWindow?

	override public func define() {
		asyncFunction("openBrowser") { try await self.openBrowser($0) }
		asyncFunction("openAuthSession") { try await self.openAuthSession($0) }
		function("dismissBrowser") { _ in self.closeBrowser("dismiss"); return nil }
		function("dismissAuthSession") { _ in self.dismissAuthSession(); return nil }
		function("scheme") { _ in Self.scheme }
		asyncFunction("pendingAuthSession") { _ in nil }
		asyncFunction("browsers") { _ in ["browserPackages": [String](), "servicePackages": [String]()] }
		asyncFunction("warmUp") { _ in nil }
		asyncFunction("mayInitWithUrl") { _ in nil }
		function("coolDown") { _ in nil }
	}

	private static var scheme: String? {
		let types = Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]]
		return types?.lazy.compactMap { $0["CFBundleURLSchemes"] as? [String] }.joined().first
	}

	private func webURL(_ text: String) throws -> URL {
		guard let url = URL(string: text), let scheme = url.scheme?.lowercased(),
			["http", "https"].contains(scheme), let host = url.host, !host.isEmpty
		else { throw ModuleError("ERR_INVALID_ARGUMENT", "Expected an http or https URL") }
		return url
	}

	@MainActor private func openBrowser(_ args: Args) async throws -> Result {
		guard Self.active == nil else { return ["type": "locked"] }
		let url = try webURL(args.string(0))
		let options = try args.options(1)
		let configuration = SFSafariViewController.Configuration()
		configuration.entersReaderIfAvailable = try options.boolOrNil("readerMode") ?? false
		configuration.barCollapsingEnabled = try options.boolOrNil("enableBarCollapsing") ?? false
		let page = SFSafariViewController(url: url, configuration: configuration)
		page.preferredControlTintColor = try color(options.stringOrNil("controlsColor"))
		page.preferredBarTintColor = try color(options.stringOrNil("toolbarColor"))
		page.dismissButtonStyle = ["done": .done, "close": .close, "cancel": .cancel][
			try options.stringOrNil("dismissButtonStyle") ?? "done"] ?? .done
		let styles: [String: UIModalPresentationStyle] = [
			"fullScreen": .fullScreen, "pageSheet": .pageSheet, "formSheet": .formSheet,
			"currentContext": .currentContext, "overFullScreen": .overFullScreen,
			"overCurrentContext": .overCurrentContext, "popover": .popover, "automatic": .automatic,
		]
		page.modalPresentationStyle = styles[try options.stringOrNil("presentationStyle") ?? ""] ?? .overFullScreen
		guard let presenter = controller, let view = presenter.viewIfLoaded, view.window != nil else {
			throw ModuleError("ERR_WEB_BROWSER", "The app has no visible view for the browser")
		}
		if let popover = page.popoverPresentationController {
			popover.sourceView = view
			popover.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 0, height: 0)
		}
		page.delegate = self
		page.presentationController?.delegate = self
		return try await withCheckedThrowingContinuation { continuation in
			Self.active = self
			browser = page
			browserResult = continuation
			presenter.present(page, animated: true)
		}
	}

	private func color(_ text: String?) throws -> UIColor? {
		guard let text else { return nil }
		guard text.hasPrefix("#"), text.utf8.count == 7, let rgb = UInt32(text.dropFirst(), radix: 16) else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "\(text) is not a color. Use #RRGGBB")
		}
		return UIColor(
			red: CGFloat((rgb >> 16) & 255) / 255, green: CGFloat((rgb >> 8) & 255) / 255,
			blue: CGFloat(rgb & 255) / 255, alpha: 1)
	}

	public func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
		if browser === controller { closeBrowser("cancel") }
	}

	public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
		if browser === presentationController.presentedViewController { closeBrowser("cancel") }
	}

	private func closeBrowser(_ type: String) {
		guard let page = browser, let result = browserResult else { return }
		browserResult = nil
		if page.presentingViewController != nil, !page.isBeingDismissed {
			page.dismiss(animated: true) {
				self.browser = nil
				Self.active = nil
				result.resume(returning: ["type": type])
			}
		} else {
			browser = nil
			Self.active = nil
			result.resume(returning: ["type": type])
		}
	}

	@MainActor private func openAuthSession(_ args: Args) async throws -> Result {
		guard Self.active == nil else { return ["type": "locked"] }
		let url = try webURL(args.string(0))
		let redirect = try args.stringOrNil(1)
		let callbackURL = redirect.flatMap { URL(string: $0) }
		guard let scheme = (redirect == nil ? Self.scheme : callbackURL?.scheme)?.lowercased(), scheme != "http" else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "The callback needs a URL scheme")
		}
		let options = try args.options(2)
		let ephemeral = try options.boolOrNil("preferEphemeralSession") ?? false
		let headers = try options.options("additionalHeaderFields")
		let id = UUID()
		let completion: ASWebAuthenticationSession.CompletionHandler = { [weak self] callback, error in
			DispatchQueue.main.async { self?.finishAuth(id, callback: callback, error: error) }
		}
		let login: ASWebAuthenticationSession
		if #available(iOS 17.4, *) {
			let callback: ASWebAuthenticationSession.Callback
			if scheme == "https" {
				guard let callbackURL, let host = callbackURL.host, !host.isEmpty else {
					throw ModuleError("ERR_INVALID_ARGUMENT", "An https callback needs a host")
				}
				callback = .https(host: host, path: callbackURL.path)
			} else {
				callback = .customScheme(scheme)
			}
			login = ASWebAuthenticationSession(url: url, callback: callback, completionHandler: completion)
			if options["additionalHeaderFields"] != nil {
				login.additionalHeaderFields = try Dictionary(uniqueKeysWithValues: headers.keys.map {
					($0, try headers.string($0))
				})
			}
		} else {
			guard options["additionalHeaderFields"] == nil else {
				throw ModuleError("ERR_INVALID_ARGUMENT", "Additional headers require iOS 17.4")
			}
			login = ASWebAuthenticationSession(url: url, callbackURLScheme: scheme, completionHandler: completion)
		}
		guard let window = controller?.viewIfLoaded?.window,
			let keyWindow = window.windowScene?.keyWindow ?? (window.isKeyWindow ? window : nil)
		else { throw ModuleError("ERR_WEB_BROWSER", "The app has no key window for sign-in") }
		login.presentationContextProvider = self
		login.prefersEphemeralWebBrowserSession = ephemeral
		return try await withCheckedThrowingContinuation { continuation in
			Self.active = self
			session = login
			sessionID = id
			authResult = continuation
			anchor = keyWindow
			Task { await self.startAuth(login, id: id) }
		}
	}

	@MainActor private func startAuth(_ login: ASWebAuthenticationSession, id: UUID) async {
		// iOS can deliver the callback while the previous sheet is still closing.
		for _ in 0..<20 {
			guard sessionID == id else { return }
			if login.canStart { break }
			try? await Task.sleep(nanoseconds: 50_000_000)
		}
		guard sessionID == id else { return }
		if !login.start() {
			finishAuth(id, callback: nil, error: ModuleError("ERR_WEB_BROWSER", "Could not start sign-in"))
		}
	}

	public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
		anchor ?? ASPresentationAnchor()
	}

	private func finishAuth(_ id: UUID, callback: URL?, error: Error?) {
		guard sessionID == id, let result = takeAuthResult() else { return }
		if let callback {
			result.resume(returning: ["type": "success", "url": callback.absoluteString])
		} else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
			result.resume(returning: ["type": "cancel"])
		} else {
			result.resume(throwing: ModuleError("ERR_WEB_BROWSER", error?.localizedDescription ?? "Sign-in gave no callback"))
		}
	}

	private func takeAuthResult() -> CheckedContinuation<Result, Error>? {
		guard let authResult else { return nil }
		defer {
			Self.active = nil
			session = nil
			sessionID = nil
			self.authResult = nil
			anchor = nil
		}
		return authResult
	}

	private func dismissAuthSession() {
		let login = session
		let result = takeAuthResult()
		login?.cancel()
		result?.resume(returning: ["type": "dismiss"])
	}

	override public func onDestroy() {
		closeBrowser("dismiss")
		dismissAuthSession()
	}
}
