import Lynx
import UIKit

/// In a debug app, shows the bundle of `sveltynx dev`. After each save the page puts the changed
/// components in itself (`hot.ts` in the `sveltynx` package), or the app loads it again. Without
/// that server, the app shows the bundle it was built with.
final class DevServer {
	private weak var controller: SveltynxViewController?
	private let load: (String?) -> Void
	private let address = Settings.devBundle
	private var task: Task<Void, Never>?
	private var overlay: UIScrollView?
	private var locating = false
	/// A page from the server runs, with no error since it was loaded, so a change can go into it.
	private var isWhole = false
	private var updating = 0
	private var tooLong: DispatchWorkItem?
	/// One session for every try. The wait for data has no end, since the server is quiet between builds.
	private let session: URLSession = {
		let configuration = URLSessionConfiguration.ephemeral
		configuration.timeoutIntervalForRequest = 24 * 3600
		configuration.timeoutIntervalForResource = 24 * 3600
		return URLSession(configuration: configuration)
	}()

	init(controller: SveltynxViewController, load: @escaping (String?) -> Void) {
		self.controller = controller
		self.load = load
	}

	func start() {
		task = Task { [weak self] in
			var loaded = false
			while !Task.isCancelled, let self {
				// With no server in a second, the app shows the bundle it was built with.
				let fallback = Task { [weak self] in
					try? await Task.sleep(nanoseconds: 1_500_000_000)
					guard !Task.isCancelled, !loaded, let self else { return }
					loaded = true
					await MainActor.run { self.load(nil) }
				}
				do {
					try await self.listen(connected: { fallback.cancel() }) { hash in
						let isFirst = !loaded
						loaded = true
						await MainActor.run {
							self.hideOverlay()
							if isFirst { self.reload() } else { self.update(hash: hash) }
						}
					}
				} catch {}
				fallback.cancel()
				// Refused at once: no server, so the app shows the bundle it was built with.
				if !loaded {
					loaded = true
					await MainActor.run { self.load(nil) }
				}
				try? await Task.sleep(nanoseconds: 1_000_000_000)
			}
		}
	}

	func reload() {
		tooLong?.cancel()
		updating = 0
		isWhole = true
		load(address)
	}

	/// Asks the page to put the new build in. It answers with `updated`, or the app loads it again.
	private func update(hash: String) {
		guard !hash.isEmpty, isWhole, let controller, controller.sendToPage("sveltynx:hot", hash, address) else {
			return reload()
		}
		updating += 1
		tooLong?.cancel()
		let item = DispatchWorkItem { [weak self] in self?.reload() }
		tooLong = item
		DispatchQueue.main.asyncAfter(deadline: .now() + 5, execute: item)
	}

	/// The page's answer.
	func updated(_ done: Bool) {
		guard updating > 0 else { return }
		if !done { return reload() }
		updating -= 1
		if updating == 0 { tooLong?.cancel() }
	}

	func stop() {
		task?.cancel()
		session.invalidateAndCancel()
	}

	/// The server says `built` when it starts listening and after each build, or sends the error.
	private func listen(connected: () -> Void, onBuilt: (String) async -> Void) async throws {
		guard let url = URL(string: "\(address)/__sveltynx/events") else { return }
		// The server is quiet between builds, so the wait for data has no end. A server that is not
		// there refuses at once, and the other case is the fallback of `start`.
		var request = URLRequest(url: url, timeoutInterval: 24 * 3600)
		request.cachePolicy = .reloadIgnoringLocalCacheData
		let (bytes, _) = try await session.bytes(for: request)
		connected()
		for try await line in bytes.lines where line.hasPrefix("data: ") {
			guard let data = line.dropFirst(6).data(using: .utf8),
				let event = try JSONSerialization.jsonObject(with: data) as? [String: Any]
			else { continue }
			switch event["type"] as? String {
			case "built": await onBuilt(event["hash"] as? String ?? "")
			case "error":
				let message = event["message"] as? String ?? ""
				await MainActor.run { self.showOverlay(title: "The app did not build", message: message) }
			default: break
			}
		}
	}

	/// Asks the server where in the source an error was, since the bundle is one long file.
	func show(error: LynxError) {
		isWhole = false
		// One mistake makes more of them, and the first is the one to fix.
		guard overlay == nil, !locating else { return }
		let raw = readable(error)
		locating = true
		showOverlay(title: "Error", message: raw)
		locating = false
		guard let url = URL(string: "\(address)/__sveltynx/stack") else { return }
		var request = URLRequest(url: url, timeoutInterval: 1)
		request.httpMethod = "POST"
		request.httpBody = Data(raw.utf8)
		session.dataTask(with: request) { data, _, _ in
			guard let data, let text = String(data: data, encoding: .utf8), !text.isEmpty else { return }
			DispatchQueue.main.async { self.showOverlay(title: "Error", message: text) }
		}.resume()
	}

	/// The engine wraps the message and the stack in layers of JSON.
	private func readable(_ error: LynxError) -> String {
		let message = (error.userInfo[LynxErrorUserInfoKeyMessage] as? String) ?? error.summaryMessage
		let stack = error.callStack
		let text = message.replacingOccurrences(
			of: "^QuickContext::\\w+\\(\\) exception!!!\\s*|main-thread\\.js exception: ", with: "", options: .regularExpression)
		return (text.trimmingCharacters(in: .whitespacesAndNewlines) + (stack.isEmpty ? "" : "\n" + stack))
	}

	func showOverlay(title: String, message: String) {
		guard let controller else { return }
		hideOverlay()
		controller.hideSplash()
		let scroll = UIScrollView(frame: controller.view.bounds)
		scroll.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		scroll.backgroundColor = UIColor(red: 0x8f / 255, green: 0x1d / 255, blue: 0x1d / 255, alpha: 1)
		scroll.accessibilityLabel = title
		let text = UILabel()
		text.numberOfLines = 0
		text.font = .monospacedSystemFont(ofSize: 13, weight: .regular)
		text.textColor = .white
		text.text = "\(title)\n\n\(message)\n\nTap to close. It reloads when you save."
		let width = controller.view.bounds.width - 40
		let height = text.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude)).height
		text.frame = CGRect(x: 20, y: 64, width: width, height: height)
		scroll.addSubview(text)
		scroll.contentSize = CGSize(width: controller.view.bounds.width, height: height + 128)
		scroll.addGestureRecognizer(UITapGestureRecognizer(target: self, action: #selector(tapped)))
		controller.view.addSubview(scroll)
		overlay = scroll
	}

	@objc private func tapped() { hideOverlay() }

	private func hideOverlay() {
		overlay?.removeFromSuperview()
		overlay = nil
	}
}
