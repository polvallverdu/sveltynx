import Foundation
import Sveltynx

/// Downloads and uploads. JavaScript gives each its number, and can stop it by that.
final class Transfers {
	private let tell: (Int, Int64, Int64) -> Void
	private let lock = NSLock()
	private var running: [Int: Transfer] = [:]

	init(tell: @escaping (Int, Int64, Int64) -> Void) { self.tell = tell }

	private func transfer(_ id: Int) -> Transfer {
		lock.lock()
		defer { lock.unlock() }
		if let transfer = running[id] { return transfer }
		let transfer = Transfer { [tell] done, total in tell(id, done, total) }
		running[id] = transfer
		return transfer
	}

	private func forget(_ id: Int) {
		lock.lock()
		defer { lock.unlock() }
		running[id] = nil
	}

	/// It may come before the transfer itself, which then does not start.
	func stop(_ id: Int, keep: Bool) { transfer(id).stop(keep: keep) }

	func stopAll() {
		lock.lock()
		let all = Array(running.values)
		lock.unlock()
		for transfer in all { transfer.stop(keep: false) }
	}

	private func request(_ options: Options) throws -> URLRequest {
		let address = try options.string("url")
		guard let url = URL(string: address), url.scheme?.hasPrefix("http") == true else {
			throw ModuleError("ERR_INVALID_URL", "\(address) is not a web address")
		}
		var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 60)
		let headers = try options.options("headers")
		for name in headers.keys { request.setValue(try headers.string(name), forHTTPHeaderField: name) }
		return request
	}

	func download(_ id: Int, _ options: Options) async throws -> [String: Any?] {
		let transfer = transfer(id)
		defer { forget(id) }
		var request = try request(options)
		let to = try fileURL(options.string("to"))
		let isFolder = try options.bool("isFolder")
		let overwrite = try options.bool("overwrite")
		let anyStatus = try options.boolOrNil("anyStatus") ?? false
		let parent = isFolder ? to : to.deletingLastPathComponent()
		guard Places.isFolder(parent) else {
			throw ModuleError(
				"ERR_DESTINATION_DOES_NOT_EXIST", "The folder for the download is not there: \(to.absoluteString)")
		}
		if !isFolder, Places.isFolder(to) {
			throw ModuleError("ERR_INVALID_TYPE_FILE", "\(to.absoluteString) is a folder")
		}
		if !isFolder, Places.exists(to), !overwrite { throw Places.taken(to) }

		try FileManager.default.createDirectory(at: Part.folder, withIntermediateDirectories: true)
		var part = try options.stringOrNil("resumeData").flatMap { Part(resumeData: $0) } ?? Part()
		// Without a sign that it is still the same file, the end could be of another one.
		if part.version == nil { try? FileManager.default.removeItem(at: part.file) }
		let start = part.size
		// A packed answer would not say how long it is.
		request.setValue("identity", forHTTPHeaderField: "accept-encoding")
		if start > 0 {
			request.setValue("bytes=\(start)-", forHTTPHeaderField: "range")
			request.setValue(part.version, forHTTPHeaderField: "if-range")
		}

		var isKept = false
		defer { if !isKept { try? FileManager.default.removeItem(at: part.file) } }
		do {
			let file = part.file
			let reply = try await transfer.run(request) { reply in
				guard anyStatus || (200...299).contains(reply.statusCode) else {
					throw ModuleError("ERR_UNABLE_TO_DOWNLOAD", "The server answered \(reply.statusCode) for \(request.url?.absoluteString ?? "")")
				}
				let goesOn = reply.statusCode == 206 && start > 0
				if !goesOn { FileManager.default.createFile(atPath: file.path, contents: nil) }
				let output = try FileHandle(forWritingTo: file)
				try output.seekToEnd()
				return (output, goesOn ? start : 0)
			}
			let target = isFolder ? to.appendingPathComponent(Self.name(reply)) : to
			if Places.exists(target), !overwrite { throw Places.taken(target) }
			try Places.put(part.file, at: target)
			return [
				"name": target.lastPathComponent, "status": reply.statusCode, "headers": Self.headers(reply),
				"resumeData": nil,
			]
		} catch {
			guard transfer.isStopped else { throw Self.failed(error, "ERR_UNABLE_TO_DOWNLOAD") }
			guard transfer.keeps else { throw Self.canceled }
			isKept = true
			if let reply = transfer.reply { part.version = Self.version(reply) }
			return ["name": nil, "status": 0, "headers": [String: String](), "resumeData": part.resumeData]
		}
	}

	func upload(_ id: Int, _ options: Options) async throws -> [String: Any?] {
		let transfer = transfer(id)
		defer { forget(id) }
		var request = try request(options)
		request.httpMethod = try options.string("method")
		let parts = try options.list("parts")
		let file: URL
		var isOurs = false
		if parts.count == 1, let part = parts[0] as? Options {
			file = try fileURL(part.string("file"))
			guard Places.isFile(file) else {
				throw ModuleError("ERR_FILE_NOT_FOUND", "There is no file at \(file.absoluteString)")
			}
		} else {
			file = try joinParts(
				(0..<parts.count).map { index -> Any in
					if let part = parts[index] as? Options { return ["file": try part.string("file")] }
					return try parts.string(index)
				})
			isOurs = true
		}
		defer { if isOurs { try? FileManager.default.removeItem(at: file) } }
		do {
			let reply = try await transfer.run(request, from: file)
			return [
				"status": reply.statusCode, "headers": Self.headers(reply),
				"body": String(decoding: transfer.body, as: UTF8.self),
			]
		} catch {
			throw transfer.isStopped ? Self.canceled : Self.failed(error, "ERR_UNABLE_TO_UPLOAD")
		}
	}

	private static let canceled = ModuleError("ERR_CANCELED", "The transfer was stopped")

	private static func failed(_ error: Error, _ code: String) -> Error {
		error is ModuleError ? error : ModuleError(code, error.localizedDescription)
	}

	private static func headers(_ reply: HTTPURLResponse) -> [String: String] {
		reply.allHeaderFields.reduce(into: [:]) { headers, pair in
			if let name = pair.key as? String, let value = pair.value as? String { headers[name.lowercased()] = value }
		}
	}

	private static func version(_ reply: HTTPURLResponse) -> String? {
		if let tag = reply.value(forHTTPHeaderField: "etag"), !tag.hasPrefix("W/") { return tag }
		return reply.value(forHTTPHeaderField: "last-modified")
	}

	/// Only a name: a server could ask for `../../Library`.
	private static func name(_ reply: HTTPURLResponse) -> String {
		let name = ((reply.suggestedFilename ?? "") as NSString).lastPathComponent
		return ["", ".", "..", "/"].contains(name) ? "download" : name
	}
}

/// What came of a download so far, and how the server marks the file it is of.
struct Part {
	static let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
		.appendingPathComponent("sveltynx-downloads", isDirectory: true)

	private let name: UUID
	var version: String?

	init() { name = UUID() }

	init?(resumeData: String) {
		guard let data = try? JSONSerialization.jsonObject(with: Data(resumeData.utf8)) as? [String: String],
			let name = data["name"].flatMap({ UUID(uuidString: $0) })
		else { return nil }
		self.name = name
		version = data["version"]
	}

	var file: URL { Self.folder.appendingPathComponent(name.uuidString) }

	var size: Int64 {
		((try? FileManager.default.attributesOfItem(atPath: file.path))?[.size] as? NSNumber)?.int64Value ?? 0
	}

	var resumeData: String {
		var data = ["name": name.uuidString]
		data["version"] = version
		return (try? JSONSerialization.data(withJSONObject: data)).map { String(decoding: $0, as: UTF8.self) } ?? ""
	}
}

/// One request. Its session is its own, so what the session tells is all about it.
private final class Transfer: NSObject, URLSessionDataDelegate {
	/// Where a download goes, and how much of it is there already.
	typealias Opening = (HTTPURLResponse) throws -> (FileHandle, Int64)

	private let report: (Int64, Int64) -> Void
	private let lock = NSLock()
	private var session: URLSession?
	private var continuation: CheckedContinuation<HTTPURLResponse, Error>?
	private var open: Opening?
	private var output: FileHandle?
	private var done: Int64 = 0
	private var total: Int64 = -1
	private var lastReport = Date.distantPast
	private var problem: Error?

	private(set) var isStopped = false
	private(set) var keeps = false
	private(set) var reply: HTTPURLResponse?
	private(set) var body = Data()

	init(report: @escaping (Int64, Int64) -> Void) { self.report = report }

	func run(_ request: URLRequest, from file: URL? = nil, open: Opening? = nil) async throws -> HTTPURLResponse {
		let configuration = URLSessionConfiguration.ephemeral
		configuration.httpShouldSetCookies = false
		configuration.httpCookieAcceptPolicy = .never
		configuration.urlCache = nil
		self.open = open
		return try await withCheckedThrowingContinuation { continuation in
			lock.lock()
			defer { lock.unlock() }
			guard !isStopped else { return continuation.resume(throwing: CancellationError()) }
			self.continuation = continuation
			let session = URLSession(configuration: configuration, delegate: self, delegateQueue: nil)
			self.session = session
			let message = Self.withCookies(request)
			let task = file.map { session.uploadTask(with: message, fromFile: $0) as URLSessionTask }
				?? session.dataTask(with: message)
			task.resume()
		}
	}

	func stop(keep: Bool) {
		lock.lock()
		defer { lock.unlock() }
		keeps = keep
		isStopped = true
		session?.invalidateAndCancel()
	}

	private static func withCookies(_ request: URLRequest) -> URLRequest {
		var request = request
		request.setValue(request.url.flatMap { AppCookies.header(for: $0) }, forHTTPHeaderField: "cookie")
		return request
	}

	/// Progress comes at most ten times a second, and once at the end.
	private func tell(_ done: Int64, _ total: Int64) {
		guard done == total || Date().timeIntervalSince(lastReport) >= 0.1 else { return }
		lastReport = Date()
		report(done, total)
	}

	// MARK: URLSession, on one queue of its own

	func urlSession(
		_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
		newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
	) {
		if let url = response.url { AppCookies.keep(response, for: url) }
		completionHandler(Self.withCookies(request))
	}

	func urlSession(
		_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
		completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
	) {
		guard let response = response as? HTTPURLResponse else { return completionHandler(.cancel) }
		if let url = response.url { AppCookies.keep(response, for: url) }
		reply = response
		if let open {
			do {
				let (output, start) = try open(response)
				self.output = output
				done = start
				if response.expectedContentLength >= 0 { total = start + response.expectedContentLength }
			} catch {
				problem = error
				return completionHandler(.cancel)
			}
		}
		completionHandler(.allow)
	}

	func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
		guard let output else { return body.append(data) }
		do {
			try output.write(contentsOf: data)
			done += Int64(data.count)
			tell(done, total)
		} catch {
			problem = error
			dataTask.cancel()
		}
	}

	func urlSession(
		_ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64, totalBytesSent: Int64,
		totalBytesExpectedToSend: Int64
	) { tell(totalBytesSent, totalBytesExpectedToSend) }

	func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
		try? output?.close()
		if error == nil, output != nil, total < 0 { report(done, done) }
		session.finishTasksAndInvalidate()
		lock.lock()
		let waiting = continuation
		continuation = nil
		self.session = nil
		lock.unlock()
		if let failure = problem ?? error {
			waiting?.resume(throwing: failure)
		} else if let reply {
			waiting?.resume(returning: reply)
		} else {
			waiting?.resume(throwing: URLError(.badServerResponse))
		}
	}
}
