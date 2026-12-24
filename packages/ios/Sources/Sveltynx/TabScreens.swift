import Lynx
import UIKit

/**
 The tabs of an iPad, with a `<native-screen>` for each. A `UITabBarController` shows them, so UIKit
 decides where the bar is: floating at the top of a wide window, in one row with the navigation bar,
 and at the bottom of a narrow one. The screens stay as they are while it moves.
 */
@available(iOS 18, *)
final class TabScreens: LynxUI<TabScreensView>, UITabBarControllerDelegate {
	/// The device has the floating bar.
	static var isSupported: Bool { UIDevice.current.userInterfaceIdiom == .pad }

	private struct Item: Equatable {
		let href: String
		let label: String
		let systemImage: String?
		let path: String?
	}

	private let tabs = UITabBarController()
	private var items: [Item] = []
	private var active: String?
	private var syncing = false
	/// How much the floating bar takes, measured on a screen without a navigation bar next to it.
	private var barHeight: CGFloat = 64
	private var told: (top: CGFloat, bottom: CGFloat)?

	override init(view: TabScreensView?) {
		super.init(view: view)
		tabs.delegate = self
		NotificationCenter.default.addObserver(
			self, selector: #selector(measure), name: SveltynxViewController.interfaceGeometryDidChange, object: nil)
	}

	override func createView() -> TabScreensView? {
		let view = TabScreensView()
		view.windowChanged = { [weak self] in self?.windowChanged() }
		view.laidOut = { [weak self] in self?.fill() }
		tabs.view.frame = view.bounds
		view.addSubview(tabs.view)
		return view
	}

	private func windowChanged() {
		if view().window != nil {
			if tabs.parent == nil, let host = view().nearestController {
				host.addChild(tabs)
				fill()
				tabs.didMove(toParent: host)
			}
			requestSync()
		} else if tabs.parent != nil {
			tabs.willMove(toParent: nil)
			tabs.removeFromParent()
		}
	}

	/// The keyboard comes over the bar, though the page ends above it.
	private func fill() {
		var frame = view().bounds
		frame.size.height += view().keyboardBelow
		if tabs.view.frame != frame { tabs.view.frame = frame }
		measure()
	}

	// MARK: Svelte's side

	@objc(__lynx_prop_config__tab_screens_options)
	class func optionsConfig() -> [String] { ["options", "setOptions", "NSDictionary*"] }

	@objc(setOptions:requestReset:)
	func setOptions(_ options: NSDictionary?, requestReset: Bool) {
		let options = requestReset ? [:] : options as? [String: Any] ?? [:]
		items = (options["items"] as? [[String: Any]] ?? []).map { item in
			Item(
				href: item["href"] as? String ?? "", label: item["label"] as? String ?? "",
				systemImage: item["systemImage"] as? String, path: item["iconPath"] as? String)
		}
		active = options["active"] as? String
		TabBarView.dress(tabs.tabBar, options)
		tabs.view.tintColor = controlColor(options["selectedColor"])
		tabs.view.backgroundColor = controlColor(options["backgroundColor"])
		requestSync()
	}

	override func insertChild(_ child: LynxUI<UIView>, at index: Int) {
		// Not into the view: the tab controller shows the screens.
		didInsertChild(child, at: index)
		requestSync()
	}

	override func willRemove(_ subComponent: LynxUI<UIView>) { requestSync() }

	/// Waits for the rest of the update, which has the items and their screens.
	private func requestSync() {
		guard !syncing else { return }
		syncing = true
		DispatchQueue.main.async { [self] in
			syncing = false
			sync()
		}
	}

	private func sync() {
		let screens = children.compactMap { $0 as? Screen }
		guard view().window != nil, screens.count == items.count else { return }
		if tabs.tabs.map(\.identifier) != items.map(\.href) {
			tabs.tabs = zip(items, screens).map { item, screen in
				screen.controller.insetsChanged = { [weak self] in self?.measure() }
				let tab = UITab(title: item.label, image: Self.image(item), identifier: item.href) { _ in screen.controller }
				tab.userInfo = item
				return tab
			}
		}
		// Not for new ones: set twice in one go, UIKit leaves out the words of the bar at the bottom.
		for (tab, item) in zip(tabs.tabs, items) where tab.userInfo as? Item != item {
			tab.title = item.label
			tab.image = Self.image(item)
			tab.userInfo = item
		}
		// Lynx finds what is under a finger itself, and the screens are all in the same place for it.
		for (item, screen) in zip(items, screens) { screen.takesTouches = item.href == active }
		if let active, let tab = tabs.tab(forIdentifier: active), tabs.selectedTab !== tab { tabs.selectedTab = tab }
		measure()
	}

	private static func image(_ item: Item) -> UIImage? {
		item.systemImage.flatMap { UIImage(systemName: $0) } ?? item.path.flatMap(TabBarView.pathImage)
	}

	// MARK: The room for the bar

	/// Tells the page what the bar covers: at the top besides `--safe-top`, for a screen without a
	/// navigation bar, or everything at the bottom.
	@objc private func measure() {
		guard let shown = tabs.selectedViewController, shown.isViewLoaded, let page = view().pageController?.view else { return }
		var now: (top: CGFloat, bottom: CGFloat) = (0, 0)
		if tabs.traitCollection.horizontalSizeClass == .regular {
			let height = shown.view.safeAreaInsets.top - page.safeAreaInsets.top
			// UIKit leaves this to the navigation bar where there is one.
			if height > 0 { barHeight = height }
			now.top = max(0, page.safeAreaInsets.top + barHeight - page.roomAtTop)
		} else {
			now.bottom = shown.view.safeAreaInsets.bottom
		}
		guard told == nil || told! != now else { return }
		told = now
		context?.eventEmitter?.send(
			LynxDetailEvent(name: "measure", targetSign: sign, detail: ["top": now.top, "bottom": now.bottom]))
	}

	// MARK: The user's side

	/// Also for the tab that is open, which goes back to its first page then.
	func tabBarController(_ controller: UITabBarController, shouldSelectTab tab: UITab) -> Bool {
		context?.eventEmitter?.send(LynxDetailEvent(name: "select", targetSign: sign, detail: ["href": tab.identifier]))
		return true
	}
}

final class TabScreensView: UIView {
	var windowChanged: (() -> Void)?
	var laidOut: (() -> Void)?

	override func didMoveToWindow() {
		super.didMoveToWindow()
		windowChanged?()
	}

	override func layoutSubviews() {
		super.layoutSubviews()
		laidOut?()
	}
}
