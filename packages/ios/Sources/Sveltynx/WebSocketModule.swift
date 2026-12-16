import Foundation

/// How much may wait to be sent, as on Android, where OkHttp closes a socket that has more.
private let mostWaiting = 16 * 1024 * 1024

/// The other half of the `WebSocket` global, which numbers its sockets. All of it is on the main thread.
final class WebSocketModule: NativeModule, URLSessionWebSocketDelegate {
	private final class Socket {
		let id: Int
		let task: URLSessionWebSocketTask
		let url: URL
		var isOpen = false
		var waiting = 0
		/// Why we gave up on it, as the system only says that it was canceled.
		var problem: String?

		init(id: Int, task: URLSessionWebSocketTask, url: URL) {
			self.id = id
			self.task = task
			self.url = url
		}
	}

	private var sockets: [Int: Socket] = [:]
	private var started: URLSession?

	/// It keeps this module until `onDestroy`.
	private func session() -> URLSession {
		if let started { return started }
		let configuration = URLSessionConfiguration.ephemeral
		configuration.httpShouldSetCookies = false
		configuration.httpCookieAcceptPolicy = .never
		configuration.urlCache = nil
		// It also counts while a socket is quiet, so `open` has a limit of its own for connecting.
		configuration.timeoutIntervalForRequest = 7 * 24 * 60 * 60
		let session = URLSession(configuration: configuration, delegate: self, delegateQueue: .main)
		started = session
		return session
	}

	override func define() {
		function("open") { [unowned self] args in
			try self.open(args.int(0), args.string(1), args.list(2), args.options(3))
			return nil
		}
		function("send") { [unowned self] args in
			guard let socket = self.sockets[try args.int(0)] else { return nil }
			switch args[1] {
			case let text as String: self.send(.string(text), size: text.utf8.count, to: socket)
			case let data as Data: self.send(.data(data), size: data.count, to: socket)
			default: throw ModuleError("ERR_INVALID_ARGUMENT", "A WebSocket sends text or bytes")
			}
			return nil
		}
		function("close") { [unowned self] args in
			let code = URLSessionWebSocketTask.CloseCode(rawValue: try args.int(1)) ?? .normalClosure
			let reason = try args.string(2)
			self.sockets[try args.int(0)]?.task.cancel(with: code, reason: reason.isEmpty ? nil : Data(reason.utf8))
			return nil
		}
		function("cancel") { [unowned self] args in
			self.sockets[try args.int(0)]?.task.cancel()
			return nil
		}
		function("waiting") { [unowned self] args in self.sockets[try args.int(0)]?.waiting ?? 0 }
	}

	private func open(_ id: Int, _ address: String, _ protocols: Args, _ headers: Options) throws {
		guard let url = URL(string: address), var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "\"\(address)\" is not an address")
		}
		// The cookies and the origin are those of the page that a browser would be on.
		parts.scheme = url.scheme == "wss" ? "https" : "http"
		guard let page = parts.url, let host = parts.percentEncodedHost else {
			throw ModuleError("ERR_INVALID_ARGUMENT", "\"\(address)\" is not an address")
		}
		var request = URLRequest(url: url)
		let port = parts.port.map { ":\($0)" } ?? ""
		request.setValue("\(parts.scheme ?? "http")://\(host)\(port)", forHTTPHeaderField: "Origin")
		if let cookie = Http.shared.cookies(for: page) { request.setValue(cookie, forHTTPHeaderField: "Cookie") }
		if protocols.count > 0 {
			let names = try (0..<protocols.count).map { try protocols.string($0) }
			request.setValue(names.joined(separator: ", "), forHTTPHeaderField: "Sec-WebSocket-Protocol")
		}
		for name in headers.keys { request.setValue(try headers.string(name), forHTTPHeaderField: name) }

		let task = session().webSocketTask(with: request)
		// The system's own limit is 1 MB.
		task.maximumMessageSize = 1 << 30
		let socket = Socket(id: id, task: task, url: page)
		sockets[id] = socket
		task.resume()
		receive(socket)
		DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak socket] in
			guard let socket, !socket.isOpen else { return }
			socket.problem = "The server did not answer in 15 seconds"
			socket.task.cancel()
		}
	}

	private func receive(_ socket: Socket) {
		socket.task.receive { [weak self, weak socket] result in
			// The delegate hears of a failure.
			guard let self, let socket, case .success(let message) = result else { return }
			switch message {
			case .string(let text): self.tell(socket, "message", ["data": text])
			case .data(let data): self.tell(socket, "message", ["data": data])
			@unknown default: break
			}
			self.receive(socket)
		}
	}

	private func send(_ message: URLSessionWebSocketTask.Message, size: Int, to socket: Socket) {
		guard socket.waiting + size <= mostWaiting else {
			socket.problem = "More than 16 MB were waiting to be sent"
			return socket.task.cancel()
		}
		socket.waiting += size
		socket.task.send(message) { [weak socket] _ in socket?.waiting -= size }
	}

	private func tell(_ socket: Socket, _ type: String, _ data: [String: Any] = [:]) {
		emit("event", data.merging(["id": socket.id, "type": type]) { own, _ in own })
	}

	private func find(_ task: URLSessionTask) -> Socket? { sockets.values.first { $0.task === task } }

	override func onDestroy() {
		for socket in sockets.values { socket.task.cancel(with: .goingAway, reason: nil) }
		started?.finishTasksAndInvalidate()
		started = nil
		sockets = [:]
	}

	// MARK: URLSessionWebSocketDelegate

	func urlSession(
		_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?
	) {
		guard let socket = find(webSocketTask) else { return }
		socket.isOpen = true
		let response = webSocketTask.response as? HTTPURLResponse
		if let response { Http.shared.keepCookies(response, for: socket.url) }
		tell(
			socket, "open",
			[
				"protocol": `protocol` ?? "",
				"extensions": response?.value(forHTTPHeaderField: "Sec-WebSocket-Extensions") ?? "",
			])
	}

	func urlSession(
		_ session: URLSession, webSocketTask: URLSessionWebSocketTask,
		didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
	) {
		guard let socket = find(webSocketTask) else { return }
		sockets[socket.id] = nil
		let text = reason.flatMap { String(data: $0, encoding: .utf8) } ?? ""
		tell(socket, "close", ["code": closeCode.rawValue, "reason": text])
	}

	func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
		guard let socket = find(task) else { return }
		sockets[socket.id] = nil
		let status = (task.response as? HTTPURLResponse)?.statusCode ?? 101
		let answer = status == 101 ? nil : "The server answered with \(status)"
		tell(
			socket, "fail",
			["message": socket.problem ?? answer ?? error?.localizedDescription ?? "The connection was lost"])
	}

	/// As in a browser. It also keeps the cookies from another server.
	func urlSession(
		_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
		newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
	) {
		completionHandler(nil)
	}
}
