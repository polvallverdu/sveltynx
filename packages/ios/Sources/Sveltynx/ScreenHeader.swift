import Lynx
import UIKit

/// `<native-screen-header>`: gives the screen it is in the system's navigation bar, with a title
/// and buttons. It draws nothing itself. The page scrolls behind the bar, as in any iOS app.
final class ScreenHeader: LynxUI<UIView> {
	private var options: [String: Any] = [:]
	private weak var screen: Screen?

	override func createView() -> UIView? {
		let view = HeaderAnchor()
		view.isHidden = true
		view.moved = { [weak self] in self?.apply() }
		return view
	}

	@objc(__lynx_prop_config__screen_header_options)
	class func optionsConfig() -> [String] { ["options", "setOptions", "NSDictionary*"] }

	@objc(setOptions:requestReset:)
	func setOptions(_ options: NSDictionary?, requestReset: Bool) {
		self.options = requestReset ? [:] : options as? [String: Any] ?? [:]
		apply()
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

	private func apply() {
		let inWindow = view().window != nil
		let found = inWindow ? enclosingScreen() : nil
		if let old = screen, old !== found { old.controller.setHeader(shown: false) }
		screen = found
		guard let controller = found?.controller else { return }

		let item = controller.navigationItem
		item.title = options["title"] as? String
		item.largeTitleDisplayMode = options["large"] as? Bool == true ? .always : .never
		controller.navigationController?.navigationBar.prefersLargeTitles = true
		controller.barTint = controlColor(options["tint"])
		controller.isBarTransparent = options["transparent"] as? Bool == true
		// Without its own look, the bar has the system's: see-through at the top, and blurred over what scrolls.
		let look = controller.isBarTransparent ? UINavigationBarAppearance() : nil
		look?.configureWithTransparentBackground()
		item.standardAppearance = look
		item.scrollEdgeAppearance = look
		item.compactAppearance = look
		item.rightBarButtonItems = buttons(options["items"]).reversed()
		var leading = buttons(options["leadingItems"])
		// The first screen has nobody to go back to, so the system shows no button for it.
		let isFirst = controller.navigationController?.viewControllers.first === controller
		if options["back"] as? Bool == true, isFirst {
			let back = UIBarButtonItem(
				image: UIImage(systemName: "chevron.backward"),
				primaryAction: UIAction { [weak self] _ in self?.emit("back") }
			)
			back.accessibilityLabel = "Back"
			leading.insert(back, at: 0)
		}
		item.leftBarButtonItems = leading
		item.leftItemsSupplementBackButton = true
		controller.setHeader(shown: options["hidden"] as? Bool != true)
	}

	private func buttons(_ raw: Any?) -> [UIBarButtonItem] {
		(raw as? [[String: Any]] ?? []).map { spec in
			let id = spec["id"] as? String ?? ""
			let title = spec["label"] as? String
			let image = (spec["systemImage"] as? String).flatMap { UIImage(systemName: $0) }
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
			return button
		}
	}

	private func menu(_ entries: [[String: Any]]) -> UIMenu {
		UIMenu(children: entries.map { entry in
			let id = entry["id"] as? String ?? ""
			let image = (entry["systemImage"] as? String).flatMap { UIImage(systemName: $0) }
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
	func tintBar() { navigationController?.navigationBar.tintColor = barTint }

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
			setContentScrollView(scroll, for: .top)
		}
	}
}
