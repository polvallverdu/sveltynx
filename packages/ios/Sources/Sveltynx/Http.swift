import CryptoKit
import Foundation
import Lynx
import LynxServiceAPI

/// Marks a request whose last answer may be used without a connection, and such an answer.
private let offline = "x-sveltynx-offline"
/// Marks a body that is a list of texts and files.
private let parts = "x-sveltynx-parts"

/// `fetch`'s other half. It keeps cookies, as a browser does, so a login on the app's own server
/// works and outlives a restart.
@objc(SveltynxHttp)
final class Http: NSObject, LynxServiceHttpProtocol {
	/// The app's only one, as a `WebSocket` sends the same cookies.
	static let shared = Http()
	private let cookies = Cookies()
	private let answers: URL = {
		let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
		return caches.appendingPathComponent("sveltynx-answers", isDirectory: true)
	}()
	private let session: URLSession
	private let redirects = Redirects()

	@objc static func sharedInstance() -> Http { shared }

	override init() {
		let configuration = URLSessionConfiguration.ephemeral
		// The cookies and the old answers are kept here, not by the system.
		configuration.httpShouldSetCookies = false
		configuration.httpCookieAcceptPolicy = .never
		configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
		configuration.urlCache = nil
		configuration.timeoutIntervalForRequest = 60
		session = URLSession(configuration: configuration, delegate: redirects, delegateQueue: nil)
		super.init()
	}

	/// Lynx binds its own service to the same protocol. This one takes its place.
	static func install() {
		let protocolName = "LynxServiceHttpProtocol"
		guard let proto = NSProtocolFromString(protocolName) else { return }
		// Looking the service up makes Lynx register what it has, so that nothing comes after us.
		_ = (LynxServices.self as AnyObject).perform(NSSelectorFromString("getInstanceWithProtocol:"), with: proto)
		let services = (LynxServices.self as AnyObject).perform(NSSelectorFromString("sharedInstance"))?
			.takeUnretainedValue()
		guard let services = services as? NSObject,
			let classes = services.value(forKey: "protocolToClassMap") as? NSMutableDictionary,
			let instances = services.value(forKey: "protocolToInstanceMap") as? NSMutableDictionary
		else { return LynxServices.registerService(withProtocol: Http.self, protocol: proto) }
		classes[protocolName] = Http.self
		instances[protocolName] = shared
	}

	// MARK: Cookies

	/// The `cookie` header for an address that starts with http: or https:.
	func cookies(for url: URL) -> String? { cookies.header(for: url) }

	/// Keeps the cookies of an answer.
	func keepCookies(_ response: HTTPURLResponse, for url: URL) {
		// The answers may hold what only the one who was signed in should see.
		if cookies.store(Self.fields(response), for: url) { try? FileManager.default.removeItem(at: answers) }
	}

	private static func fields(_ response: HTTPURLResponse) -> [String: String] {
		response.allHeaderFields.reduce(into: [:]) { fields, pair in
			if let name = pair.key as? String, let value = pair.value as? String { fields[name] = value }
		}
	}

	/// For the app's own requests, not on the main thread.
	func get(_ address: String, headers: [String: String] = [:]) throws -> (status: Int, body: Data) {
		let request = LynxHttpRequest()
		request.url = address
		request.httpMethod = "GET"
		let response = try send(request, headers: headers)
		return (Int(response.statusCode), response.httpBody ?? Data())
	}

	// MARK: LynxServiceHttpProtocol

	func invoke(with request: LynxHttpRequest, callback: @escaping LynxHttpCallback) {
		DispatchQueue.global(qos: .userInitiated).async { callback(self.answer(request)) }
	}

	func invokeStreaming(
		with request: LynxHttpRequest,
		callback: @escaping LynxHttpCallback,
		with delegate: LynxHttpStreamingDelegate
	) {
		invoke(with: request, callback: callback)
	}

	func setHttpInterceptor(_ interceptor: LynxHttpInterceptor) -> Bool { false }

	// MARK: Answers

	private func answer(_ request: LynxHttpRequest) -> LynxHttpResponse {
		let url = request.url ?? ""
		var headers = request.httpHeaders ?? [:]
		let mayUseOld = headers.keys.contains { $0.lowercased() == offline }
		headers = headers.filter { $0.key.lowercased() != offline }
		let file = answers.appendingPathComponent(hash(url))
		do {
			let response = try send(request, headers: headers)
			if mayUseOld, response.statusCode == 200, let body = response.httpBody {
				try? FileManager.default.createDirectory(at: answers, withIntermediateDirectories: true)
				try? body.write(to: file)
			}
			return response
		} catch {
			if mayUseOld, let body = try? Data(contentsOf: file) {
				return response(200, "OK", url, body, ["content-type": "application/json", offline: "1"])
			}
			#if DEBUG
			NSLog("[sveltynx] no answer for %@ (%@, old answer allowed: %d)", url, error.localizedDescription, mayUseOld ? 1 : 0)
			#endif
			// Status 0 is what `fetch` turns into a rejection.
			return response(0, error.localizedDescription, url, Data(), [:])
		}
	}

	private func send(_ request: LynxHttpRequest, headers: [String: String]) throws -> LynxHttpResponse {
		let hasFiles = headers.keys.contains { $0.lowercased() == parts }
		var headers = headers.filter { $0.key.lowercased() != parts }
		guard var url = URL(string: request.url ?? "") else { throw URLError(.badURL) }
		var method = request.httpMethod ?? "GET"
		var body = request.httpBody
		let file = hasFiles ? try body.map(joinParts) : nil
		defer { if let file { try? FileManager.default.removeItem(at: file) } }
		// Followed here, because each step may set a cookie and the last one's address is needed.
		for _ in 0..<20 {
			var message = URLRequest(url: url, timeoutInterval: 60)
			message.httpMethod = method
			for (name, value) in headers { message.setValue(value, forHTTPHeaderField: name) }
			if let cookie = cookies(for: url) { message.setValue(cookie, forHTTPHeaderField: "cookie") }
			let hasBody = !(body ?? Data()).isEmpty && method != "GET" && method != "HEAD"
			if hasBody, file == nil { message.httpBody = body }
			let (data, reply) = try load(message, from: hasBody ? file : nil)
			guard let http = reply as? HTTPURLResponse else { throw URLError(.badServerResponse) }
			keepCookies(http, for: url)
			let status = http.statusCode
			if (300...399).contains(status), status != 304, let location = http.value(forHTTPHeaderField: "location"),
				let next = URL(string: location, relativeTo: url)?.absoluteURL
			{
				// As in a browser, a token is only for the server it was sent to.
				if next.host != url.host || next.port != url.port || next.scheme != url.scheme {
					headers = headers.filter { $0.key.lowercased() != "authorization" }
				}
				url = next
				if status == 303 || (status < 303 && method == "POST") {
					method = "GET"
					body = nil
				}
				continue
			}
			var answered: [String: String] = [:]
			for (name, value) in Self.fields(http) { answered[name.lowercased()] = value }
			return response(
				status, HTTPURLResponse.localizedString(forStatusCode: status), url.absoluteString, data, answered)
		}
		throw URLError(.httpTooManyRedirects)
	}

	/// A task that does not follow redirects, waited for here, on a thread of its own.
	private func load(_ message: URLRequest, from file: URL?) throws -> (Data, URLResponse) {
		let wait = DispatchSemaphore(value: 0)
		var result: Result<(Data, URLResponse), Error> = .failure(URLError(.unknown))
		let done = { (data: Data?, reply: URLResponse?, error: Error?) in
			if let error { result = .failure(error) } else if let reply { result = .success((data ?? Data(), reply)) }
			wait.signal()
		}
		let task: URLSessionDataTask =
			file.map { session.uploadTask(with: message, fromFile: $0, completionHandler: done) }
			?? session.dataTask(with: message, completionHandler: done)
		task.resume()
		wait.wait()
		return try result.get()
	}

	private func response(
		_ status: Int, _ text: String, _ url: String, _ body: Data, _ headers: [String: String]
	) -> LynxHttpResponse {
		let response = LynxHttpResponse()
		response.statusCode = status
		response.statusText = text
		response.url = url
		response.httpBody = body
		// Lynx passes on only the address that was asked for.
		response.httpHeaders = headers.merging(["x-sveltynx-url": url]) { $1 }
		return response
	}

	private func hash(_ text: String) -> String {
		SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
	}
}

/// Stops URLSession from following redirects, so `Http` can.
private final class Redirects: NSObject, URLSessionTaskDelegate {
	func urlSession(
		_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
		newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
	) {
		completionHandler(nil)
	}
}

/// The rules of a browser's cookie jar, kept in the app's private storage.
private final class Cookies {
	private let lock = NSLock()
	private var jar: [HTTPCookie] = []
	private let file: URL = {
		let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
		try? FileManager.default.createDirectory(at: support, withIntermediateDirectories: true)
		return support.appendingPathComponent("sveltynx-cookies.plist")
	}()

	init() {
		guard let data = try? Data(contentsOf: file),
			let list = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [[String: Any]]
		else { return }
		jar = list.compactMap { properties in
			HTTPCookie(properties: Dictionary(uniqueKeysWithValues: properties.map { (HTTPCookiePropertyKey($0.key), $0.value) }))
		}.filter(isLive)
	}

	private func isLive(_ cookie: HTTPCookie) -> Bool { cookie.expiresDate.map { $0 > Date() } ?? true }

	func header(for url: URL) -> String? {
		lock.lock()
		defer { lock.unlock() }
		jar = jar.filter(isLive)
		let matching = jar.filter { matches($0, url) }
			.sorted { $0.path.count > $1.path.count }
		return matching.isEmpty ? nil : HTTPCookie.requestHeaderFields(with: matching)["Cookie"]
	}

	/// Returns whether a cookie changed, which is what signing in or out does.
	func store(_ fields: [String: String], for url: URL) -> Bool {
		guard fields.keys.contains(where: { $0.lowercased() == "set-cookie" }) else { return false }
		lock.lock()
		defer { lock.unlock() }
		let before = header(unlocked: url)
		let headers = fields.reduce(into: [String: String]()) { $0[$1.key.lowercased() == "set-cookie" ? "Set-Cookie" : $1.key] = $1.value }
		for cookie in HTTPCookie.cookies(withResponseHeaderFields: headers, for: url) {
			jar.removeAll { $0.name == cookie.name && $0.domain == cookie.domain && $0.path == cookie.path }
			// A cookie with a date in the past is how a server takes one away.
			if isLive(cookie) { jar.append(cookie) }
		}
		save()
		return header(unlocked: url) != before
	}

	private func header(unlocked url: URL) -> String? {
		let matching = jar.filter(isLive).filter { matches($0, url) }.sorted { $0.path.count > $1.path.count }
		return matching.isEmpty ? nil : HTTPCookie.requestHeaderFields(with: matching)["Cookie"]
	}

	private func matches(_ cookie: HTTPCookie, _ url: URL) -> Bool {
		guard let host = url.host?.lowercased() else { return false }
		let domain = cookie.domain.lowercased()
		let bare = domain.hasPrefix(".") ? String(domain.dropFirst()) : domain
		let hostMatches = domain.hasPrefix(".") ? (host == bare || host.hasSuffix("." + bare)) : host == bare
		let path = url.path.isEmpty ? "/" : url.path
		let pathMatches = path == cookie.path || path.hasPrefix(cookie.path.hasSuffix("/") ? cookie.path : cookie.path + "/")
		return hostMatches && pathMatches && (!cookie.isSecure || url.scheme == "https")
	}

	private func save() {
		let list = jar.map { cookie in
			Dictionary(uniqueKeysWithValues: (cookie.properties ?? [:]).map { ($0.key.rawValue, $0.value) })
		}
		if let data = try? PropertyListSerialization.data(fromPropertyList: list, format: .binary, options: 0) {
			try? data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
		}
	}
}
