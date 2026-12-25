import Lynx
import UIKit

/// `<native-screen-header>`: gives the screen it is in the system's navigation bar, with a title
/// and buttons. It draws nothing itself. The page scrolls behind the bar, as in any iOS app.
final class ScreenHeader: LynxUI<UIView> {
	private var options: [String: Any] = [:]
	private weak var screen: Screen?
	/// What the bar has now.
	private var applied: (options: NSDictionary, isFirst: Bool)?
	private var told: (height: CGFloat, isInset: Bool)?

	override func createView() -> UIView? {
		let view = HeaderAnchor()
		view.isHidden = true
		view.moved = { [weak self] in
			if self?.view().window != nil { self?.apply() } else { DispatchQueue.main.async { self?.apply() } }
		}
		return view
	}

	@objc(__lynx_prop_config__screen_header_options)
	class func optionsConfig() -> [String] { ["options", "setOptions", "NSDictionary*"] }

	@objc(setOptions:requestReset:)
	func setOptions(_ options: NSDictionary?, requestReset: Bool) {
		self.options = requestReset ? [:] : options as? [String: Any] ?? [:]
		apply()
	}

	override init(view: UIView?) {
		super.init(view: view)
		NotificationCenter.default.addObserver(
			self, selector: #selector(measure), name: SveltynxViewController.interfaceGeometryDidChange, object: nil)
	}

	private func enclosingScreen() -> Screen? {
		var ui: AnyObject? = parent
		while let current = ui {
			if let screen = current as? Screen { return screen }
			ui = (current as? LynxUI<UIView>)?.parent
		}
		return nil
	}

	private func emit(_ name: String, _ detail: [String: Any] = [:]) {
		context?.eventEmitter?.send(LynxDetailEvent(name: name, targetSign: sign, detail: detail))
	}

	/// The stack calls this before it moves to the screen, so the bar comes along with it. A screen
	/// under another one is in no window either, and keeps its bar for when the user comes back.
	func apply() {
		let found = enclosingScreen()
		// Where another page took this one's place, that page's header has the bar already.
		if let old = screen, old !== found, old.controller.header === self {
			old.controller.header = nil
			old.controller.insetsChanged = nil
			old.controller.setHeader(shown: false)
		}
		let isNew = screen !== found
		screen = found
		guard let controller = found?.controller else { return }
		// The page also comes here while UIKit moves the bar along with it, and what is set then shows at once.
		let next = (options: options as NSDictionary, isFirst: controller.isFirst)
		if isNew || controller.header !== self || applied.map({ $0 == next }) != true { fill(controller) }
		applied = next
		controller.header = self
		controller.insetsChanged = { [weak self] in self?.measure() }
		controller.setHeader(shown: options["hidden"] as? Bool != true)
		DispatchQueue.main.async { [weak self] in self?.measure() }
	}

	private func fill(_ controller: ScreenController) {
		let item = controller.navigationItem
		item.title = options["title"] as? String
		item.largeTitleDisplayMode = options["large"] as? Bool == true ? .always : .never
		controller.navigationController?.navigationBar.prefersLargeTitles = true
		controller.barTint = controlColor(options["tint"])
		controller.isBarTransparent = options["transparent"] as? Bool == true
		// Without its own look, the bar has the system's: see-through at the top, and blurred over what scrolls.
		let look = controller.isBarTransparent ? UINavigationBarAppearance() : nil
		look?.configureWithTransparentBackground()
		// The title is still what the next screen's button back says.
		item.titleView = controller.isBarTransparent ? UIView() : nil
		item.standardAppearance = look
		item.scrollEdgeAppearance = look
		item.compactAppearance = look
		item.rightBarButtonItems = buttons(options["items"]).reversed()
		var leading = buttons(options["leadingItems"])
		// The first screen has nobody to go back to, so the system shows no button for it.
		if options["back"] as? Bool == true, controller.isFirst {
			let back = UIBarButtonItem(
				image: UIImage(systemName: "chevron.backward"),
				primaryAction: UIAction { [weak self] _ in self?.emit("back") }
			)
			back.accessibilityLabel = "Back"
			leading.insert(back, at: 0)
		}
		item.leftBarButtonItems = leading
		item.leftItemsSupplementBackButton = true
		// iOS 26 does not give the bar's own color to its glass buttons.
		if #available(iOS 26, *) {
			for button in (item.leftBarButtonItems ?? []) + (item.rightBarButtonItems ?? []) where button.style != .prominent && button.tintColor == nil {
				button.tintColor = controller.barTint
			}
		}
	}

	/// Tells the page how much room to keep free, as the bar's height is UIKit's to choose.
	@objc private func measure() {
		guard let controller = screen?.controller, controller.showsHeader, controller.isViewLoaded,
			let page = controller.view.pageController?.view
		else { return }
		let height = controller.view.safeAreaInsets.top - page.roomAtTop
		let isInset = controller.titleScroll != nil
		guard height > 0, height != told?.height || isInset != told?.isInset else { return }
		// A large title changes the height all the time, and the scroll view knows it already.
		if isInset, told?.isInset == true { return }
		told = (height, isInset)
		emit("measure", ["height": height, "inset": isInset])
	}

	/// An SF Symbol, or the path that the other platforms draw.
	private func image(_ spec: [String: Any]) -> UIImage? {
		(spec["systemImage"] as? String).flatMap { UIImage(systemName: $0) }
			?? (spec["path"] as? String).flatMap(SVGPath.parse).map(IconView.image)
	}

	private func buttons(_ raw: Any?) -> [UIBarButtonItem] {
		(raw as? [[String: Any]] ?? []).map { spec in
			let id = spec["id"] as? String ?? ""
			let title = spec["label"] as? String
			let image = image(spec)
			let button: UIBarButtonItem
			if let entries = spec["menu"] as? [[String: Any]] {
				button = UIBarButtonItem(title: image == nil ? title : nil, image: image, menu: menu(entries))
			} else {
				let action = UIAction { [weak self] _ in self?.emit("press", ["id": id]) }
				button = UIBarButtonItem(title: image == nil ? title : nil, image: image, primaryAction: action)
			}
			button.accessibilityLabel = title
			button.isEnabled = spec["disabled"] as? Bool != true
			if spec["prominent"] as? Bool == true { button.style = .done }
			if spec["destructive"] as? Bool == true { button.tintColor = .systemRed }
			return button
		}
	}

	private func menu(_ entries: [[String: Any]]) -> UIMenu {
		UIMenu(children: entries.map { entry in
			let id = entry["id"] as? String ?? ""
			let image = image(entry)
			if let nested = entry["menu"] as? [[String: Any]] {
				return UIMenu(title: entry["label"] as? String ?? "", image: image, children: menu(nested).children)
			}
			var attributes: UIMenuElement.Attributes = []
			if entry["destructive"] as? Bool == true { attributes.insert(.destructive) }
			if entry["disabled"] as? Bool == true { attributes.insert(.disabled) }
			return UIAction(title: entry["label"] as? String ?? "", image: image, attributes: attributes) { [weak self] _ in
				self?.emit("press", ["id": id])
			}
		})
	}
}

/// Over a map, only the buttons of a transparent bar take touches, as on the other platforms.
final class ScreenBar: UINavigationBar {
	var isSeeThrough = false

	override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
		let found = super.hitTest(point, with: event)
		guard isSeeThrough else { return found }
		var view = found
		while let one = view, one !== self {
			if one is UIControl { return found }
			view = one.superview
		}
		return nil
	}
}

/// Tells the header when Lynx has put it in a screen, and when it takes it away.
private final class HeaderAnchor: UIView {
	var moved: (() -> Void)?

	override func didMoveToWindow() {
		super.didMoveToWindow()
		moved?()
	}
}

extension ScreenController {
	/// Shows or hides the navigation bar for this screen, now if it is the one in front.
	func setHeader(shown: Bool) {
		showsHeader = shown
		guard let navigation = navigationController, navigation.topViewController === self else { return }
		navigation.setNavigationBarHidden(!shown, animated: false)
		tintBar()
		followScroll()
	}

	/// The stack has one bar, and each screen a color for its buttons.
	func tintBar() {
		guard let navigation = navigationController else { return }
		navigation.navigationBar.tintColor = barTint
		(navigation.navigationBar as? ScreenBar)?.isSeeThrough = isBarTransparent
		// The button back belongs to the screen it leads to.
		guard let index = navigation.viewControllers.firstIndex(of: self), index > 0 else { return }
		let previous = navigation.viewControllers[index - 1].navigationItem
		// Over a map there is room for the arrow, not for the other screen's title.
		let mode: UINavigationItem.BackButtonDisplayMode = isBarTransparent ? .minimal : .default
		if previous.backButtonDisplayMode != mode { previous.backButtonDisplayMode = mode }
		let label = isBarTransparent ? "" : previous.title
		// On iOS 26 its glass has a color of its own.
		guard #available(iOS 26, *), previous.backBarButtonItem?.tintColor != barTint || previous.backBarButtonItem?.title != label
		else { return }
		let back = UIBarButtonItem(title: label, style: .plain, target: nil, action: nil)
		back.tintColor = barTint
		previous.backBarButtonItem = barTint == nil ? nil : back
	}

	/// The bar blurs and fades what scrolls behind it, which UIKit does for a scroll view it knows of.
	func followScroll() {
		guard showsHeader else { return }
		func find(_ view: UIView) -> UIScrollView? {
			if let scroll = view as? UIScrollView, scroll.bounds.height > 100 { return scroll }
			return view.subviews.lazy.compactMap(find).first
		}
		DispatchQueue.main.async { [self] in
			guard isViewLoaded, let scroll = find(view) else { return }
			// iOS 26 fades out what scrolls to the top, where a transparent bar shows it.
			if #available(iOS 26, *) { scroll.topEdgeEffect.isHidden = isBarTransparent }
			guard !isBarTransparent else { return setContentScrollView(nil, for: .top) }
			if navigationItem.largeTitleDisplayMode == .always, titleScroll !== scroll {
				// Lynx's list places its rows itself, and something else can be above a scroll view.
				// The title stays large there.
				guard !(scroll is UICollectionView), scroll.convert(scroll.bounds, to: view).minY < 1 else {
					return setContentScrollView(nil, for: .top)
				}
				titleScroll = scroll
				scroll.contentInsetAdjustmentBehavior = .always
				scroll.alwaysBounceVertical = true
				setContentScrollView(scroll, for: .top)
				if scroll.contentOffset.y <= 0 {
					// The title is small until the page is pulled down that far.
					scroll.contentOffset.y = -scroll.adjustedContentInset.top - 60
					navigationController?.view.layoutIfNeeded()
					scroll.contentOffset.y = -scroll.adjustedContentInset.top
				}
			}
			// The page keeps the home indicator free by itself.
			if let titleScroll { titleScroll.contentInset.bottom = -titleScroll.safeAreaInsets.bottom }
			setContentScrollView(scroll, for: .top)
			insetsChanged?()
		}
	}
}
