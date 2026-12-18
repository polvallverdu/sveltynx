#if DEBUG
import Lynx
import UIKit

/// Connects the debug build to a bundle server and follows its build events.
final class DevClient: NSObject {
	private struct Manifest: Decodable {
		struct Packages: Decodable { let ios: [String: String] }
		let name: String
		let web: Int
		let packages: Packages
	}

	private struct Recent: Codable {
		let address: String
		let name: String
	}

	private static let recentKey = "sveltynx-dev-recent"
	private weak var controller: SveltynxViewController?
	private var task: Task<Void, Never>?
	private var screen: UIView?
	private var overlay: UIView?
	private var notice: UIView?
	private var address: String?
	/// A page from the server runs, with no error since it was loaded, so a new build can go into it.
	private var isWhole = false
	private var updating = 0
	private var tooLong: DispatchWorkItem?
	private(set) var website = Settings.server
	private var recent: [Recent] {
		guard let data = UserDefaults.standard.data(forKey: Self.recentKey) else { return [] }
		return (try? JSONDecoder().decode([Recent].self, from: data)) ?? []
	}

	// The server is quiet between builds.
	private let session: URLSession = {
		let configuration = URLSessionConfiguration.ephemeral
		configuration.timeoutIntervalForRequest = 24 * 3600
		configuration.timeoutIntervalForResource = 24 * 3600
		return URLSession(configuration: configuration)
	}()

	init(controller: SveltynxViewController) {
		self.controller = controller
		super.init()
		let press = UILongPressGestureRecognizer(target: self, action: #selector(pressed))
		press.numberOfTouchesRequired = 3
		press.cancelsTouchesInView = false
		controller.view.addGestureRecognizer(press)
	}

	func start(link: String?) {
		if let link, open(link: link) { return }
		let local = Self.parse(Settings.devBundle)
		let last = recent.first?.address
		let candidates = [last, local == last ? nil : local].compactMap { $0 }
		connect(candidates, reportFailure: false)
	}

	func stop() {
		task?.cancel()
		session.invalidateAndCancel()
		displayLink?.invalidate()
	}

	func open(link: String) -> Bool {
		guard let parts = URLComponents(string: link), parts.scheme?.lowercased() == "sveltynx-dev" else { return false }
		guard parts.host?.lowercased() == Bundle.main.bundleIdentifier?.lowercased() else {
			goHome("This development link is for \(parts.host ?? "another app").")
			return true
		}
		openAddress(link)
		return true
	}

	private static func parse(_ text: String) -> String? {
		var value = text.trimmingCharacters(in: .whitespacesAndNewlines)
		if URLComponents(string: value)?.scheme?.lowercased() == "sveltynx-dev" {
			guard let address = URLComponents(string: value)?.queryItems?.first(where: { $0.name == "url" })?.value
			else { return nil }
			value = address
		}
		guard !value.isEmpty, !value.contains(where: \.isWhitespace) else { return nil }
		if !value.contains("://") { value = "http://" + value }
		guard let input = URLComponents(string: value), let scheme = input.scheme?.lowercased(),
			scheme == "http" || scheme == "https", let host = input.host, !host.isEmpty,
			input.user == nil, input.password == nil, input.port.map({ (1...65535).contains($0) }) ?? true
		else { return nil }
		var origin = URLComponents()
		origin.scheme = scheme
		origin.host = host
		origin.port = input.port ?? (scheme == "http" ? 8090 : nil)
		return origin.url?.absoluteString
	}

	private func openAddress(_ text: String) {
		guard let url = Self.parse(text) else {
			goHome("Enter an address such as 192.168.1.20:8090.")
			return
		}
		connect([url], reportFailure: true)
	}

	private func connect(_ candidates: [String], reportFailure: Bool) {
		reset()
		if reportFailure, let url = candidates.first {
			showScreen { stack in
				stack.addArrangedSubview(label("Connecting", style: .title1))
				stack.addArrangedSubview(label(url))
				stack.addArrangedSubview(button("Back") { [weak self] in self?.goHome() })
			}
		}
		task = Task { @MainActor [weak self] in
			for url in candidates {
				guard !Task.isCancelled else { return }
				if let manifest = await Self.manifest(at: url), !Task.isCancelled {
					self?.accept(url, manifest: manifest)
					return
				}
			}
			guard !Task.isCancelled else { return }
			let problem = reportFailure ? candidates.first.map {
				"No answer from \($0). Is sveltynx dev running, and is the phone on the same Wi-Fi as the computer?"
			} : nil
			self?.goHome(problem)
		}
	}

	private static func manifest(at address: String) async -> Manifest? {
		guard let url = URL(string: "\(address)/__sveltynx/manifest") else { return nil }
		let configuration = URLSessionConfiguration.ephemeral
		configuration.timeoutIntervalForResource = 1
		let session = URLSession(configuration: configuration)
		defer { session.finishTasksAndInvalidate() }
		let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 1)
		guard let (data, response) = try? await session.data(for: request),
			(response as? HTTPURLResponse)?.statusCode == 200
		else { return nil }
		return try? JSONDecoder().decode(Manifest.self, from: data)
	}

	private func accept(_ url: String, manifest: Manifest, force: Bool = false) {
		let list = Bundle.main.object(forInfoDictionaryKey: "SveltynxNativePackages") as? String ?? ""
		var installed: [String: String] = [:]
		for item in list.split(separator: ",") {
			guard let at = item.lastIndex(of: "@"), at != item.startIndex else { continue }
			installed[String(item[..<at])] = String(item[item.index(after: at)...])
		}
		let project = manifest.packages.ios
		let missing = project.keys.filter { installed[$0] == nil }.sorted()
		if !missing.isEmpty, !force {
			showScreen { stack in
				stack.addArrangedSubview(label("Build the app again", style: .title1))
				stack.addArrangedSubview(label("\(manifest.name) uses native packages missing from this build:"))
				for name in missing { stack.addArrangedSubview(label(name)) }
				stack.addArrangedSubview(label("On the computer, run sveltynx ios"))
				stack.addArrangedSubview(button("Open anyway") { [weak self] in
					self?.accept(url, manifest: manifest, force: true)
				})
				stack.addArrangedSubview(button("Back") { [weak self] in self?.goHome() })
			}
			return
		}
		address = url
		var web = URLComponents(string: url)
		web?.port = (1...65535).contains(manifest.web) ? manifest.web : 5173
		website = web?.url?.absoluteString ?? Settings.server
		let entries = [Recent(address: url, name: manifest.name)] + recent.filter { $0.address != url }
		UserDefaults.standard.set(try? JSONEncoder().encode(Array(entries.prefix(5))), forKey: Self.recentKey)
		hideScreen()
		let changed = project.keys.filter { name in installed[name].map { $0 != project[name] } ?? false }.sorted()
		if !changed.isEmpty { showNotice("Built with other versions: " + changed.joined(separator: ", ")) }
		let session = session
		task = Task { @MainActor [weak self] in
			guard let endpoint = URL(string: "\(url)/__sveltynx/events") else { return }
			var loaded = false
			while !Task.isCancelled {
				do {
					let (bytes, response) = try await session.bytes(from: endpoint)
					guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
					for try await line in bytes.lines where line.hasPrefix("data: ") {
						guard !Task.isCancelled, let self else { return }
						guard let event = (try? JSONSerialization.jsonObject(with: Data(line.dropFirst(6).utf8))) as? [String: String]
						else { continue }
						switch event["type"] {
						case "built":
							self.hideOverlay()
							if loaded { self.update(hash: event["hash"] ?? "") } else { self.reload() }
							loaded = true
						case "error": self.showOverlay(title: "The app did not build", message: event["message"] ?? "")
						default: break
						}
					}
				} catch {}
				try? await Task.sleep(nanoseconds: 1_000_000_000)
			}
		}
	}

	private func reset() {
		closeMenu()
		task?.cancel()
		address = nil
		isWhole = false
		tooLong?.cancel()
		updating = 0
		website = Settings.server
		hideOverlay()
		hideScreen()
		notice?.removeFromSuperview()
		setPerformance(false)
		controller?.unload()
	}

	func goHome(_ problem: String? = nil) {
		reset()
		showScreen { stack in
			let name = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? "Sveltynx"
			stack.addArrangedSubview(label(name, style: .largeTitle))
			stack.addArrangedSubview(label("Development build", style: .subheadline))
			if let problem { stack.addArrangedSubview(label(problem)) }
			if !recent.isEmpty { stack.addArrangedSubview(label("Recent", style: .headline)) }
			for entry in recent {
				stack.addArrangedSubview(button("\(entry.name)\n\(entry.address)") { [weak self] in
					self?.openAddress(entry.address)
				})
			}
			typealias Scanner = UIViewController & SveltynxDevScanner
			if let scanner = NSClassFromString("SveltynxCameraDevScanner") as? Scanner.Type {
				stack.addArrangedSubview(button("Scan a QR code") { [weak self] in
					guard let self, let controller = self.controller else { return }
					let scanner = scanner.init()
					scanner.onScan = { [weak self] text, problem in
						if let text { self?.openAddress(text) }
						else if let problem { self?.goHome(problem) }
					}
					controller.present(scanner, animated: true)
				})
			} else {
				stack.addArrangedSubview(label("Scan the code from sveltynx dev with the Camera app."))
			}
			let field = UITextField()
			field.placeholder = "192.168.1.20:8090"
			field.accessibilityLabel = "Development server address"
			field.borderStyle = .roundedRect
			field.keyboardType = .URL
			field.autocapitalizationType = .none
			field.autocorrectionType = .no
			stack.addArrangedSubview(field)
			stack.addArrangedSubview(button("Connect") { [weak self, weak field] in
				self?.openAddress(field?.text ?? "")
			})
			stack.addArrangedSubview(button("The bundle inside the app") { [weak self] in
				self?.reset()
				self?.reload()
			})
		}
	}

	func reload() {
		hideOverlay()
		tooLong?.cancel()
		updating = 0
		isWhole = address != nil
		controller?.load(server: address)
	}

	/// After a save: asks the page to put the changed components in itself (`hot.ts` in the
	/// `sveltynx` package). It answers with `updated`, or the app loads it again.
	private func update(hash: String) {
		guard !hash.isEmpty, isWhole, let address, let controller, controller.sendToPage("sveltynx:hot", hash, address) else {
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

	func show(error: LynxError) {
		isWhole = false
		guard overlay == nil else { return }
		let raw = readable(error)
		showOverlay(title: "Error", message: raw)
		guard let address, let shown = overlay, let url = URL(string: "\(address)/__sveltynx/stack") else { return }
		var request = URLRequest(url: url, timeoutInterval: 5)
		request.httpMethod = "POST"
		request.setValue("text/plain; charset=utf-8", forHTTPHeaderField: "Content-Type")
		request.httpBody = Data(raw.utf8)
		URLSession.shared.dataTask(with: request) { [weak self, weak shown] data, response, _ in
			guard (response as? HTTPURLResponse)?.statusCode == 200,
				let data, let text = String(data: data, encoding: .utf8), !text.isEmpty else { return }
			DispatchQueue.main.async {
				guard let self, let shown, self.overlay === shown else { return }
				self.showOverlay(title: "Error", message: text)
			}
		}.resume()
	}

	/// Lynx can put the JavaScript error and its backtrace inside a JSON report.
	private func readable(_ error: LynxError) -> String {
		let message = (error.userInfo[LynxErrorUserInfoKeyMessage] as? String) ?? error.summaryMessage
		var text = jsonObject(message)?["error"] as? String ?? message
		var stack = error.callStack
		if let raw = jsonObject(text)?["rawError"] as? [String: Any],
			let description = raw["message"] as? String {
			text = description
			stack = raw["stack"] as? String ?? stack
		} else if text.contains("\n    at ") {
			stack = ""
		}
		text = text.replacingOccurrences(
			of: "^QuickContext::\\w+\\(\\) exception!!!\\s*|main-thread\\.js exception: ", with: "", options: .regularExpression)
		return text.trimmingCharacters(in: .whitespacesAndNewlines) + (stack.isEmpty ? "" : "\n" + stack)
	}

	private func jsonObject(_ text: String) -> [String: Any]? {
		(try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any]
	}

	func showOverlay(title: String, message: String) {
		hideOverlay()
		controller?.hideSplash()
		let actions = UIStackView(arrangedSubviews: [
			button("Reload") { [weak self] in self?.reload() },
			button("Dismiss") { [weak self] in self?.hideOverlay() },
			button("Copy") { UIPasteboard.general.string = message },
		])
		actions.distribution = .fillEqually
		actions.spacing = 8
		actions.overrideUserInterfaceStyle = .dark
		overlay = page(background: UIColor(red: 0.56, green: 0.11, blue: 0.11, alpha: 1), footer: actions) { stack in
			stack.addArrangedSubview(label(title, style: .title2, color: .white))
			let details = label(message, color: .white)
			details.font = .monospacedSystemFont(ofSize: 13, weight: .regular)
			stack.addArrangedSubview(details)
		}
	}

	private func hideOverlay() {
		overlay?.removeFromSuperview()
		overlay = nil
	}

	private func hideScreen() {
		screen?.removeFromSuperview()
		screen = nil
	}

	private func showScreen(_ content: (UIStackView) -> Void) {
		hideScreen()
		controller?.hideSplash()
		screen = page(background: .systemBackground, content)
	}

	private func page(background: UIColor, footer: UIView? = nil, _ content: (UIStackView) -> Void) -> UIView? {
		guard let root = controller?.view else { return nil }
		let page = UIView(frame: root.bounds)
		page.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		page.backgroundColor = background
		page.accessibilityViewIsModal = true
		root.addSubview(page)
		let scroll = UIScrollView()
		scroll.keyboardDismissMode = .onDrag
		let stack = UIStackView()
		stack.axis = .vertical
		stack.spacing = 12
		for view in [scroll, stack] { view.translatesAutoresizingMaskIntoConstraints = false }
		page.addSubview(scroll)
		scroll.addSubview(stack)
		let safe = page.safeAreaLayoutGuide
		let body = scroll.contentLayoutGuide
		let bottom = page.keyboardLayoutGuide.topAnchor
		if let footer {
			footer.translatesAutoresizingMaskIntoConstraints = false
			page.addSubview(footer)
			NSLayoutConstraint.activate([
				footer.bottomAnchor.constraint(equalTo: bottom, constant: -12),
				footer.leadingAnchor.constraint(equalTo: safe.leadingAnchor, constant: 20),
				footer.trailingAnchor.constraint(equalTo: safe.trailingAnchor, constant: -20),
			])
		}
		NSLayoutConstraint.activate([
			scroll.topAnchor.constraint(equalTo: safe.topAnchor),
			scroll.bottomAnchor.constraint(equalTo: footer?.topAnchor ?? bottom),
			scroll.leadingAnchor.constraint(equalTo: safe.leadingAnchor),
			scroll.trailingAnchor.constraint(equalTo: safe.trailingAnchor),
			stack.topAnchor.constraint(equalTo: body.topAnchor, constant: 20),
			stack.bottomAnchor.constraint(equalTo: body.bottomAnchor, constant: -20),
			stack.leadingAnchor.constraint(equalTo: body.leadingAnchor, constant: 20),
			stack.trailingAnchor.constraint(equalTo: body.trailingAnchor, constant: -20),
			stack.widthAnchor.constraint(equalTo: scroll.frameLayoutGuide.widthAnchor, constant: -40),
		])
		content(stack)
		return page
	}

	private func label(_ text: String, style: UIFont.TextStyle = .body, color: UIColor = .label) -> UILabel {
		let label = UILabel()
		label.text = text
		label.textColor = color
		label.font = .preferredFont(forTextStyle: style)
		label.adjustsFontForContentSizeCategory = true
		label.numberOfLines = 0
		return label
	}

	private func button(_ title: String, _ action: @escaping () -> Void) -> UIButton {
		var configuration = UIButton.Configuration.tinted()
		configuration.title = title
		let button = UIButton(configuration: configuration, primaryAction: UIAction { _ in action() })
		button.titleLabel?.numberOfLines = 0
		return button
	}

	private func showNotice(_ text: String) {
		guard let root = controller?.view else { return }
		let notice = label(text, style: .footnote)
		notice.backgroundColor = .secondarySystemBackground
		pinAtTop(notice, in: root)
		self.notice = notice
		DispatchQueue.main.asyncAfter(deadline: .now() + 4) { [weak notice] in notice?.removeFromSuperview() }
	}

	// Lynx DevTool on iOS is available through CocoaPods. This app uses Swift Package Manager.
	struct Item {
		let name: String
		let collapses: Bool
		let fire: () -> Void
	}

	var items: [Item] = []
	private weak var menu: UIAlertController?

	@objc private func pressed(_ gesture: UILongPressGestureRecognizer) {
		if gesture.state == .began { showMenu() }
	}

	func showMenu() {
		guard screen == nil, let controller, controller.view.window != nil else { return }
		var presenter: UIViewController = controller
		while let next = presenter.presentedViewController, !next.isBeingDismissed { presenter = next }
		guard menu == nil, !presenter.isBeingDismissed else { return }
		let sheet = UIAlertController(title: "Developer menu", message: address, preferredStyle: .actionSheet)
		func action(_ title: String, _ run: @escaping () -> Void) {
			sheet.addAction(UIAlertAction(title: title, style: .default) { _ in run() })
		}
		action("Reload") { [weak self] in self?.reload() }
		action("Go home") { [weak self] in self?.goHome() }
		action(displayLink == nil ? "Show performance" : "Hide performance") { [weak self] in
			guard let self else { return }
			self.setPerformance(self.displayLink == nil)
		}
		if let address { action("Copy the address") { UIPasteboard.general.string = address } }
		for item in items {
			action(item.name) { [weak self, weak sheet] in
				item.fire()
				guard !item.collapses else { return }
				if sheet?.transitionCoordinator?.animate(alongsideTransition: nil, completion: { _ in
					DispatchQueue.main.async { self?.showMenu() }
				}) != true {
					DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self?.showMenu() }
				}
			}
		}
		sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel))
		sheet.popoverPresentationController?.sourceView = presenter.view
		sheet.popoverPresentationController?.sourceRect = presenter.view.bounds
		menu = sheet
		presenter.present(sheet, animated: true)
	}

	func closeMenu() {
		guard let menu, !menu.isBeingDismissed else { return }
		menu.dismiss(animated: true)
	}

	private var performance: UILabel?
	private var displayLink: CADisplayLink?
	private var frameStart = 0.0
	private var lastFrame = 0.0
	private var frames = 0
	private var slowest = 0.0
	private var loadStart = 0.0
	private var loadTime = 0.0

	func willLoad() { loadStart = CACurrentMediaTime() }
	func firstScreen() { loadTime = (CACurrentMediaTime() - loadStart) * 1000 }

	private func setPerformance(_ enabled: Bool) {
		displayLink?.invalidate()
		displayLink = nil
		performance?.removeFromSuperview()
		performance = nil
		guard enabled, let root = controller?.view else { return }
		let bar = label("Measuring…", style: .caption1)
		bar.textAlignment = .center
		bar.backgroundColor = .secondarySystemBackground
		pinAtTop(bar, in: root)
		performance = bar
		frameStart = CACurrentMediaTime()
		lastFrame = 0
		frames = 0
		slowest = 0
		let clock = CADisplayLink(target: self, selector: #selector(frame))
		clock.add(to: .main, forMode: .common)
		displayLink = clock
	}

	@objc private func frame(_ clock: CADisplayLink) {
		let now = clock.timestamp
		if lastFrame > 0 { slowest = max(slowest, now - lastFrame) }
		lastFrame = now
		frames += 1
		guard now - frameStart >= 1 else { return }
		var info = mach_task_basic_info()
		var count = mach_msg_type_number_t(MemoryLayout<mach_task_basic_info>.size / MemoryLayout<integer_t>.size)
		let status = withUnsafeMutablePointer(to: &info) {
			$0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
				task_info(mach_task_self_, task_flavor_t(MACH_TASK_BASIC_INFO), $0, &count)
			}
		}
		let memory = status == KERN_SUCCESS ? "\(info.resident_size >> 20) MB" : "— MB"
		performance?.text = "\(frames) frames  ·  \(Int(slowest * 1000)) ms slowest  ·  \(memory)  ·  \(Int(loadTime)) ms load"
		frameStart = now
		frames = 0
		slowest = 0
	}

	private func pinAtTop(_ view: UIView, in root: UIView) {
		view.translatesAutoresizingMaskIntoConstraints = false
		root.addSubview(view)
		NSLayoutConstraint.activate([
			view.topAnchor.constraint(equalTo: root.safeAreaLayoutGuide.topAnchor),
			view.leadingAnchor.constraint(equalTo: root.safeAreaLayoutGuide.leadingAnchor),
			view.trailingAnchor.constraint(equalTo: root.safeAreaLayoutGuide.trailingAnchor),
		])
	}
}

/// Implemented by the camera package when it is installed.
public protocol SveltynxDevScanner: AnyObject {
	init()
	var onScan: ((String?, String?) -> Void)? { get set }
}
#endif
