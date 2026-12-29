import Lynx
import UIKit

private let bundleName = "main.lynx.bundle"

/// The app's only screen. It shows the bundle that `sveltynx build` made.
open class SveltynxViewController: UIViewController {
	public static let interfaceGeometryDidChange = Notification.Name("SveltynxInterfaceGeometryDidChange")
	public var interfaceOrientationMask: UIInterfaceOrientationMask?
	open override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
		interfaceOrientationMask ?? super.supportedInterfaceOrientations
	}

	/// The screens that are open, so a reload or a restart by iOS comes back to them.
	var history: String?
	private var link: String?
	private var lynxView: LynxView?
	private let cover = SplashCover()
	private var lifecycle: Lifecycle?
	private var modules: ModuleHost?
	#if DEBUG
	private(set) var devClient: DevClient?
	#endif
	private(set) var keyboard: Keyboard?
	private var keyboardHeight: CGFloat { keyboard?.height ?? 0 }
	/// What Lynx draws in.
	var pageView: UIView? { lynxView }
	private var laidOut = CGSize.zero
	private var toldSize = CGSize.zero
	private var ready = false
	/// On the screen, also behind an alert of iOS. What the page knows of it.
	private var isActive = true
	private let updates = Updates.shared
	private let pictures = Pictures()
	private let fonts = Fonts()
	/// Where the page on the screen came from.
	private var server: String?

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

		keyboard = Keyboard(self)
		followCorner()
		let center = NotificationCenter.default
		center.addObserver(
			self, selector: #selector(enterForeground), name: UIApplication.willEnterForegroundNotification, object: nil
		)
		center.addObserver(
			self, selector: #selector(enterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
		center.addObserver(
			self, selector: #selector(localeDidChange), name: NSLocale.currentLocaleDidChangeNotification, object: nil)
		if #available(iOS 17, *) {
			registerForTraitChanges([UITraitUserInterfaceStyle.self]) { (self: Self, _) in self.updateProps() }
		}

		#if DEBUG
		let client = DevClient(controller: self)
		devClient = client
		let launchLink = link
		if launchLink.flatMap({ URLComponents(string: $0)?.scheme?.lowercased() }) == "sveltynx-dev" {
			link = nil
		}
		client.start(link: launchLink)
		#else
		load(server: nil)
		#endif
	}

	open override func viewDidAppear(_ animated: Bool) {
		super.viewDidAppear(animated)
		updateProps()
		becomeFirstResponder()
	}

	// MARK: Loading

	/// An event for the page's background thread. False if there is no page.
	func sendToPage(_ name: String, _ values: String...) -> Bool {
		guard let lynxView else { return false }
		lynxView.sendGlobalEvent(name, withParams: values)
		return true
	}

	/// Shows the newest bundle that the app has, from its start.
	func reload() {
		// Not inside the call from JavaScript, as that goes away.
		DispatchQueue.main.async { self.load(server: self.server) }
	}

	func unload() {
		if let old = lynxView {
			old.removeFromSuperview()
			old.clearForDestroy()
		}
		modules?.destroy()
		lynxView = nil
		modules = nil
		lifecycle = nil
	}

	/// For the keys of an iPad's keyboard, and in development for the shake that opens the menu.
	open override var canBecomeFirstResponder: Bool {
		#if DEBUG
		return true
		#else
		return UIDevice.current.userInterfaceIdiom == .pad
		#endif
	}

	#if DEBUG
	open override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
		super.motionEnded(motion, with: event)
		if motion == .motionShake { devClient?.showMenu() }
	}
	#endif

	/// Escape on a keyboard closes a dialog or a sheet of the page, as it does the system's own.
	open override var keyCommands: [UIKeyCommand]? {
		guard BackHandler.isActive else { return super.keyCommands }
		let command = UIKeyCommand(input: UIKeyCommand.inputEscape, modifierFlags: [], action: #selector(escape))
		return (super.keyCommands ?? []) + [command]
	}

	@objc private func escape() { BackHandler.back() }

	/// Shows the app from the start, from the development server's address or from the app itself.
	func load(server: String?) {
		self.server = server
		#if DEBUG
		devClient?.willLoad()
		Assets.setDevAddress(server)
		#endif
		unload()
		let freshModules = ModuleHost(controller: self)
		modules = freshModules
		updates?.launch()
		let provider = BundleProvider(server: server)
		let fresh = PageView { [weak self] builder in
			guard let self else { return }
			let config = LynxConfig(provider: provider)
			config.register(SveltynxModule.self, param: self)
			config.register(LynxModules.self, param: freshModules)
			Elements.register(in: config)
			builder.config = config
			builder.enableMTSModule = true
			builder.enableGenericResourceFetcher = .true
			builder.mediaResourceFetcher = self.pictures
			builder.addLynxResourceProvider(LYNX_PROVIDER_TYPE_FONT, provider: self.fonts)
			builder.frame = self.view.bounds
			builder.fontScale = UIFontMetrics.default.scaledValue(for: 1)
			builder.screenSize = UIScreen.main.bounds.size
			builder.colorScheme = self.systemColors
		}
		freshModules.attach(fresh)
		fresh.layoutWidthMode = .exact
		fresh.layoutHeightMode = .exact
		fresh.backgroundColor = .clear
		let lifecycle = Lifecycle(self, link: link)
		fresh.addLifecycleClient(lifecycle)
		self.lifecycle = lifecycle
		lynxView = fresh
		var props = shellProps()
		props["storage"] = Storage.all
		#if DEBUG
		props["server"] = devClient?.website ?? Settings.server
		#else
		props["server"] = Settings.server
		#endif
		props["history"] = history as Any? ?? NSNull()
		props["link"] = link as Any? ?? NSNull()
		link = nil
		fresh.updateGlobalProps(with: props)
		if cover.superview === view {
			view.insertSubview(fresh, belowSubview: cover)
		} else {
			view.insertSubview(fresh, at: 0)
		}
		layoutLynx(force: true)
		fresh.loadTemplate(fromURL: bundleName, initData: nil)
	}

	/// Tells the page about a link that was opened while the app was running.
	func open(link: String) {
		#if DEBUG
		if devClient?.open(link: link) == true { return }
		#endif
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
			"locale": Locale.preferredLanguages.first ?? "en-US",
			"safeArea": [
				"top": Int(view.roomAtTop.rounded()),
				"right": Int(insets.right.rounded()),
				"bottom": keyboard ? 0 : Int(insets.bottom.rounded()),
				"left": Int(insets.left.rounded()),
			],
			"window": windowSize(),
			"hasSystemTabs": Self.hasSystemTabs,
			"keyboard": keyboard,
			"isActive": isActive,
			"colorSchemeChoice": chosen,
			"colorScheme": chosen == "system" ? system : chosen,
		]
	}

	private static var hasSystemTabs: Bool {
		if #available(iOS 18, *) { return TabScreens.isSupported }
		return false
	}

	/// In points, as `@media (min-width)` counts them. The keyboard does not change it.
	private func windowSize() -> [String: Any] {
		["width": Double(view.bounds.width), "height": Double(view.bounds.height)]
	}

	/// What the phone is set to, whatever the app chose for itself.
	private func systemStyle() -> UIUserInterfaceStyle {
		let style = view.window?.windowScene?.screen.traitCollection.userInterfaceStyle ?? UIScreen.main.traitCollection.userInterfaceStyle
		return style == .dark ? .dark : .light
	}

	/// For `@media (prefers-color-scheme)`, which on the website does not hear of the app's choice either.
	private var systemColors: LynxColorScheme { systemStyle() == .dark ? .dark : .light }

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
		lynxView?.update(systemColors)
		lynxView?.updateGlobalProps(with: shellProps())
	}

	open override func viewSafeAreaInsetsDidChange() {
		super.viewSafeAreaInsetsDidChange()
		updateProps()
	}

	/// The three buttons of a free window come and go without a change of UIKit's safe area.
	private func followCorner() {
		guard #available(iOS 26, *), UIDevice.current.userInterfaceIdiom == .pad else { return }
		let tracker = SizeTracker()
		tracker.isUserInteractionEnabled = false
		tracker.translatesAutoresizingMaskIntoConstraints = false
		tracker.moved = { [weak self] in
			guard let self else { return }
			updateProps()
			NotificationCenter.default.post(name: Self.interfaceGeometryDidChange, object: self)
		}
		view.insertSubview(tracker, at: 0)
		let free = view.layoutGuide(for: .safeArea(cornerAdaptation: .vertical))
		NSLayoutConstraint.activate([
			tracker.topAnchor.constraint(equalTo: free.topAnchor),
			tracker.bottomAnchor.constraint(equalTo: free.bottomAnchor),
			tracker.leadingAnchor.constraint(equalTo: free.leadingAnchor),
			tracker.widthAnchor.constraint(equalToConstant: 1),
		])
	}

	/// The page gets shorter above the keyboard, so what is at its end stays in sight.
	func keyboardMoved(isNew: Bool) {
		// The splash screen's color is behind the page, and the keyboard is see-through.
		if isNew { view.backgroundColor = .systemBackground }
		layoutLynx(force: false)
		if isNew { updateProps() }
	}

	@objc private func localeDidChange() { DispatchQueue.main.async { self.updateProps() } }

	open override func viewDidLayoutSubviews() {
		super.viewDidLayoutSubviews()
		NotificationCenter.default.post(name: Self.interfaceGeometryDidChange, object: self)
		layoutLynx(force: false)
	}

	private func layoutLynx(force: Bool) {
		guard let lynxView else { return }
		let size = CGSize(width: view.bounds.width, height: max(0, view.bounds.height - keyboardHeight))
		guard force || size != laidOut else { return }
		laidOut = size
		lynxView.frame = CGRect(origin: .zero, size: size)
		lynxView.updateViewport(withPreferredLayoutWidth: size.width, preferredLayoutHeight: size.height, needLayout: true)
		guard force || view.bounds.size != toldSize else { return }
		toldSize = view.bounds.size
		lynxView.updateGlobalProps(with: ["window": windowSize()])
	}

	open override func traitCollectionDidChange(_ previous: UITraitCollection?) {
		super.traitCollectionDidChange(previous)
		if #unavailable(iOS 17) { updateProps() }
	}

	@objc private func enterForeground() {
		lynxView?.onEnterForeground()
		tellActive(true)
		modules?.each { $0.onForeground() }
	}

	@objc private func enterBackground() {
		// While the page still runs.
		tellActive(false)
		modules?.each { $0.onBackground() }
		lynxView?.onEnterBackground()
	}

	private func tellActive(_ on: Bool) {
		isActive = on
		lynxView?.updateGlobalProps(with: ["isActive": on])
	}

	deinit {
		#if DEBUG
		devClient?.stop()
		#endif
		modules?.destroy()
		NotificationCenter.default.removeObserver(self)
	}

	// MARK: Lynx's side

	/// Shows the bundle from before the update, if the update is what failed. The link that opened the
	/// app is for that one then.
	private func goBack(_ reason: String, link: String?) -> Bool {
		guard updates?.failed(reason) == true else { return false }
		self.link = link
		// Not inside the call from Lynx, as its view goes away.
		DispatchQueue.main.async { self.load(server: nil) }
		return true
	}

	/// What Lynx says about one page. It reports in the order they happen.
	private final class Lifecycle: NSObject, LynxViewLifecycle {
		private weak var controller: SveltynxViewController?
		private let link: String?
		private var error = ""
		private var isShown = false

		init(_ controller: SveltynxViewController, link: String?) {
			self.controller = controller
			self.link = link
		}

		/// On the main thread, and not for a page that another one has replaced.
		private func report(_ view: LynxView, _ body: @escaping (SveltynxViewController) -> Void) {
			DispatchQueue.main.async { [weak view] in
				guard let controller = self.controller, let view, controller.lynxView === view else { return }
				body(controller)
			}
		}

		func lynxViewDidFirstScreen(_ view: LynxView!) {
			report(view) { controller in
				#if DEBUG
				if !self.isShown { controller.devClient?.firstScreen() }
				#endif
				self.isShown = true
				// The page threw before it drew anything. Lynx calls this then too.
				if controller.lynxView?.subviews.isEmpty != false, controller.goBack(self.error, link: self.link) { return }
				controller.hideSplash()
				controller.updates?.succeeded()
				controller.updates?.lookOnce()
			}
		}

		/// The bundle is not there, or is no bundle.
		func lynxView(_ view: LynxView!, didLoadFailedWithUrl url: String!, error: Error!) {
			let message = Self.message(error)
			report(view) { controller in
				if controller.goBack(message, link: self.link) { return }
				controller.hideSplash()
				#if DEBUG
				controller.devClient?.showOverlay(title: "The app did not load", message: message)
				#endif
			}
		}

		func lynxView(_ view: LynxView!, didRecieveError error: Error!) {
			let message = Self.message(error)
			report(view) { controller in
				if controller.updates?.running == nil { controller.hideSplash() }
				guard let lynxError = error as? LynxError, lynxError.level == LynxErrorLevelError else { return }
				// An update that never gets to a first screen must not leave the user with the splash.
				if controller.updates?.running != nil, !self.isShown {
					DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
						self.report(view) { controller in
							if !self.isShown, !controller.goBack(message, link: self.link) { controller.hideSplash() }
						}
					}
				}
				self.error = message
				#if DEBUG
				controller.devClient?.show(error: lynxError)
				#endif
			}
		}

		private static func message(_ error: Error?) -> String {
			(error as? LynxError)?.summaryMessage ?? error?.localizedDescription ?? ""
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
					data = try Data(contentsOf: Assets.file(url))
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
