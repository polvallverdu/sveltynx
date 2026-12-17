import Lynx
import UIKit

private let bundleName = "main.lynx.bundle"

/// The app's only screen. It shows the bundle that `sveltynx build` made.
open class SveltynxViewController: UIViewController {
	/// The screens that are open, so a reload or a restart by iOS comes back to them.
	var history: String?
	private var link: String?
	private var lynxView: LynxView?
	private let cover = SplashCover()
	private var lifecycle: Lifecycle?
	private var modules: ModuleHost?
	private var devServer: DevServer?
	private var keyboardHeight: CGFloat = 0
	private var laidOut = CGSize.zero
	private var ready = false

	public init(link: String?, history: String?) {
		self.link = link
		self.history = history
		super.init(nibName: nil, bundle: nil)
	}

	public required init?(coder: NSCoder) { nil }

	open override func viewDidLoad() {
		super.viewDidLoad()
		view.backgroundColor = SplashCover.background
		cover.frame = view.bounds
		cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		view.addSubview(cover)

		let center = NotificationCenter.default
		center.addObserver(
			self, selector: #selector(keyboardWillChange), name: UIResponder.keyboardWillChangeFrameNotification,
			object: nil)
		center.addObserver(
			self, selector: #selector(keyboardWillChange), name: UIResponder.keyboardWillHideNotification, object: nil)
		center.addObserver(
			self, selector: #selector(enterForeground), name: UIApplication.willEnterForegroundNotification, object: nil
		)
		center.addObserver(
			self, selector: #selector(enterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
		if #available(iOS 17, *) {
			registerForTraitChanges([UITraitUserInterfaceStyle.self]) { (self: Self, _) in self.updateProps() }
		}

		if Settings.isDebug {
			devServer = DevServer(controller: self) { [weak self] server in self?.load(server: server) }
			devServer?.start()
		} else {
			load(server: nil)
		}
	}

	open override func viewDidAppear(_ animated: Bool) {
		super.viewDidAppear(animated)
		updateProps()
	}

	// MARK: Loading

	/// Shows the app from the start, from the development server's address or from the app itself.
	func load(server: String?) {
		if let old = lynxView {
			old.removeFromSuperview()
			old.clearForDestroy()
		}
		modules?.destroy()
		let freshModules = ModuleHost(controller: self)
		modules = freshModules
		let provider = BundleProvider(server: server)
		let fresh = LynxView { [weak self] builder in
			guard let self else { return }
			let config = LynxConfig(provider: provider)
			config.register(SveltynxModule.self, param: self)
			config.register(LynxModules.self, param: freshModules)
			Elements.register(in: config)
			builder.config = config
			builder.enableMTSModule = true
			builder.frame = self.view.bounds
			builder.fontScale = UIFontMetrics.default.scaledValue(for: 1)
			builder.screenSize = UIScreen.main.bounds.size
		}
		fresh.layoutWidthMode = .exact
		fresh.layoutHeightMode = .exact
		fresh.backgroundColor = .clear
		let lifecycle = Lifecycle(self)
		fresh.addLifecycleClient(lifecycle)
		self.lifecycle = lifecycle
		lynxView = fresh
		var props = shellProps()
		props["storage"] = Storage.all
		props["server"] = devServer != nil ? Settings.devServer : Settings.server
		props["history"] = history as Any? ?? NSNull()
		props["link"] = link as Any? ?? NSNull()
		link = nil
		fresh.updateGlobalProps(with: props)
		view.insertSubview(fresh, belowSubview: cover)
		layoutLynx(force: true)
		fresh.loadTemplate(fromURL: bundleName, initData: nil)
	}

	/// Tells the page about a link that was opened while the app was running.
	func open(link: String) {
		guard let lynxView else {
			self.link = link
			return
		}
		lynxView.updateGlobalProps(with: ["openedLink": link, "openedAt": String(DispatchTime.now().uptimeNanoseconds)])
	}

	func frameOf(_ element: Int, in view: UIView) -> CGRect? {
		guard let lynxView, let index = Int32(exactly: element),
			let element = lynxView.findUI(by: index), lynxView.window === view.window, view.window != nil
		else { return nil }
		return lynxView.convert(element.getBoundingClientRect(), to: view)
	}

	func hideSplash() {
		guard !ready else { return }
		ready = true
		UIView.animate(withDuration: 0.2, animations: { self.cover.alpha = 0 }) { _ in self.cover.removeFromSuperview() }
	}

	// MARK: The phone's edges, keyboard and colors

	func shellProps() -> [String: Any] {
		let chosen = Storage.colorScheme
		let system = systemStyle() == .dark ? "dark" : "light"
		let insets = view.safeAreaInsets
		let keyboard = keyboardHeight > 0
		return [
			"platform": "ios",
			"safeArea": [
				"top": Int(insets.top.rounded()),
				"right": Int(insets.right.rounded()),
				"bottom": keyboard ? 0 : Int(insets.bottom.rounded()),
				"left": Int(insets.left.rounded()),
			],
			"keyboard": keyboard,
			"colorSchemeChoice": chosen,
			"colorScheme": chosen == "system" ? system : chosen,
		]
	}

	/// What the phone is set to, whatever the app chose for itself.
	private func systemStyle() -> UIUserInterfaceStyle {
		let style = view.window?.windowScene?.screen.traitCollection.userInterfaceStyle ?? UIScreen.main.traitCollection.userInterfaceStyle
		return style == .dark ? .dark : .light
	}

	static var interfaceStyle: UIUserInterfaceStyle {
		switch Storage.colorScheme {
		case "dark": return .dark
		case "light": return .light
		default: return .unspecified
		}
	}

	func updateProps() {
		let style = Self.interfaceStyle
		if view.window?.overrideUserInterfaceStyle != style { view.window?.overrideUserInterfaceStyle = style }
		lynxView?.updateGlobalProps(with: shellProps())
	}

	open override func viewSafeAreaInsetsDidChange() {
		super.viewSafeAreaInsetsDidChange()
		updateProps()
	}

	@objc private func keyboardWillChange(_ note: Notification) {
		let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect) ?? .zero
		let overlap = note.name == UIResponder.keyboardWillHideNotification
			? 0 : max(0, view.bounds.maxY - view.convert(end, from: nil).minY)
		guard overlap != keyboardHeight else { return }
		keyboardHeight = overlap
		// The page gets shorter above the keyboard, so what is at its bottom stays in sight.
		layoutLynx(force: false)
		updateProps()
	}

	open override func viewDidLayoutSubviews() {
		super.viewDidLayoutSubviews()
		layoutLynx(force: false)
	}

	private func layoutLynx(force: Bool) {
		guard let lynxView else { return }
		let size = CGSize(width: view.bounds.width, height: max(0, view.bounds.height - keyboardHeight))
		guard force || size != laidOut else { return }
		laidOut = size
		lynxView.frame = CGRect(origin: .zero, size: size)
		lynxView.updateViewport(withPreferredLayoutWidth: size.width, preferredLayoutHeight: size.height, needLayout: true)
	}

	open override func traitCollectionDidChange(_ previous: UITraitCollection?) {
		super.traitCollectionDidChange(previous)
		if #unavailable(iOS 17) { updateProps() }
	}

	@objc private func enterForeground() {
		lynxView?.onEnterForeground()
		modules?.each { $0.onForeground() }
	}

	@objc private func enterBackground() {
		modules?.each { $0.onBackground() }
		lynxView?.onEnterBackground()
	}

	deinit {
		devServer?.stop()
		modules?.destroy()
		NotificationCenter.default.removeObserver(self)
	}

	// MARK: Lynx's side

	/// What Lynx says about the page. It reports in the order they happen.
	private final class Lifecycle: NSObject, LynxViewLifecycle {
		private weak var controller: SveltynxViewController?
		init(_ controller: SveltynxViewController) { self.controller = controller }

		func lynxViewDidFirstScreen(_ view: LynxView!) {
			DispatchQueue.main.async { self.controller?.hideSplash() }
		}

		func lynxView(_ view: LynxView!, didRecieveError error: Error!) {
			DispatchQueue.main.async {
				self.controller?.hideSplash()
				guard let lynxError = error as? LynxError, lynxError.level == LynxErrorLevelError else { return }
				self.controller?.devServer?.show(error: lynxError)
			}
		}
	}
}

/// Gives Lynx the bundle: from the development server, or from the app itself.
private final class BundleProvider: NSObject, LynxTemplateProvider {
	private let server: String?
	init(server: String?) { self.server = server }

	func loadTemplate(withUrl url: String!, onComplete callback: LynxTemplateLoadBlock!) {
		DispatchQueue.global(qos: .userInitiated).async {
			do {
				let data: Data
				if let server = self.server {
					guard let address = URL(string: "\(server)/\(url!)") else { throw URLError(.badURL) }
					data = try Data(contentsOf: address)
				} else {
					guard let file = Bundle.main.url(forResource: "bundle/\(url!)", withExtension: nil) else {
						throw CocoaError(.fileNoSuchFile)
					}
					data = try Data(contentsOf: file)
				}
				callback(data, nil)
			} catch {
				callback(nil, error)
			}
		}
	}
}

/// The color and the icon that the launch screen shows, until the first screen is there.
final class SplashCover: UIView {
	static var background: UIColor { UIColor(named: "SveltynxSplash") ?? .systemBackground }

	override init(frame: CGRect) {
		super.init(frame: frame)
		backgroundColor = Self.background
		if let image = UIImage(named: "SveltynxSplash") {
			let icon = UIImageView(image: image)
			icon.contentMode = .center
			icon.frame = bounds
			icon.autoresizingMask = [.flexibleWidth, .flexibleHeight]
			addSubview(icon)
		}
	}

	required init?(coder: NSCoder) { nil }
}
