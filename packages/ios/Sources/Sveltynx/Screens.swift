import Lynx
import UIKit

/// Sends an event to the element in Svelte's tree, which `onname` handles.
private func emit(_ ui: LynxUI<UIView>, _ name: String) {
	ui.context?.eventEmitter?.send(LynxDetailEvent(name: name, targetSign: ui.sign, detail: nil))
}

/// One screen. A [ScreenController] shows its view.
final class Screen: LynxUI<UIView> {
	let controller: ScreenController
	/// Whether Lynx finds this screen under a finger.
	var takesTouches = true
	private(set) var isLeaving = false
	/// What is over the whole app, and comes and goes with this screen.
	var pinned: PinnedElements?
	/// What Lynx took out in this update, and where each view was.
	private var removed: [(box: UIView, child: LynxUI<UIView>, index: Int)] = []

	override init(view: UIView?) {
		controller = ScreenController()
		super.init(view: view)
		controller.screen = self
	}

	override func createView() -> UIView? { UIView() }

	override func shouldHitTest(_ point: CGPoint, with event: UIEvent?) -> Bool {
		!isLeaving && takesTouches && super.shouldHitTest(point, with: event)
	}

	override func willRemove(_ child: LynxUI<UIView>) {
		if !keeps(child, in: view()) { super.willRemove(child) }
	}

	/// Lynx takes what has a `z-index` out of the screen or a box in it on its own, right before or after
	/// the screen itself. A screen that leaves still shows for a moment, and it has to stay whole. True
	/// when the child has to stay in its box.
	func keeps(_ child: LynxUI<UIView>, in box: UIView) -> Bool {
		guard let index = box.subviews.firstIndex(of: child.view()) else { return false }
		if isLeaving {
			child.detachManagedLayersFromView()
			return true
		}
		if removed.isEmpty {
			DispatchQueue.main.async { [weak self] in self?.removed.removeAll() }
		}
		removed.append((box, child, index))
		return false
	}

	override func propsDidUpdate() {
		super.propsDidUpdate()
		controller.followBackground()
	}

	/// Keeps the outgoing screen whole while UIKit animates it.
	func leave() {
		isLeaving = true
		controller.keepBackground()
		for (box, child, index) in removed.reversed() where child.view().superview == nil {
			box.insertSubview(child.view(), at: min(index, box.subviews.count))
			child.backgroundManager?.applyEffect(true)
			child.detachManagedLayersFromView()
		}
		removed.removeAll()
	}

	/// Tells Svelte that the user left, so it takes the screen out of its tree.
	func reportPopped() { emit(self, "popped") }
}

/// What the navigation controller moves. Lynx draws a screen's background and border as layers
/// next to its view, so the view needs a parent of its own that moves with them.
final class ScreenController: UIViewController {
	weak var screen: Screen?
	/// Whether a `<native-screen-header>` asked for the navigation bar on this screen.
	var showsHeader = false
	/// The one that has the bar now.
	weak var header: ScreenHeader?
	/// Whether it comes or goes, or another one covers it.
	private(set) var isMoving = false { didSet { screen?.pinned?.follow() } }
	/// Whether only the bar's buttons show, over the page.
	var isBarTransparent = false
	var barTint: UIColor?
	/// Whether no other screen is under this one.
	var isFirst = false
	/// Hears of the room that the bar takes.
	var insetsChanged: (() -> Void)?
	/// The scroll view that a large title gets smaller with. UIKit keeps the bar's room free in it.
	weak var titleScroll: UIScrollView?

	override func loadView() { view = ScreenFrame() }

	override func viewSafeAreaInsetsDidChange() {
		super.viewSafeAreaInsetsDidChange()
		insetsChanged?()
	}

	override func viewDidLoad() {
		super.viewDidLoad()
		guard let content = screen?.view() else { return }
		content.removeFromSuperview()
		view.addSubview(content)
		screen?.backgroundManager?.applyEffect(true)
	}

	/// Each screen says whether it has the bar, so it comes and goes with the screen. UIKit calls this
	/// for the screen that stays too, when the user does not finish a swipe back.
	override func viewWillAppear(_ animated: Bool) {
		super.viewWillAppear(animated)
		if animated { isMoving = true }
		navigationController?.setNavigationBarHidden(!showsHeader, animated: animated)
		if let transitionCoordinator {
			transitionCoordinator.animate(alongsideTransition: { [weak self] _ in self?.tintBar() })
		} else {
			tintBar()
		}
		followScroll()
	}

	override func viewDidAppear(_ animated: Bool) {
		super.viewDidAppear(animated)
		isMoving = false
	}

	override func viewWillDisappear(_ animated: Bool) {
		super.viewWillDisappear(animated)
		isMoving = true
	}

	/// Lynx's background ends with the page. This one goes on under the keyboard, in the same color.
	func followBackground() {
		guard isViewLoaded, screen?.isLeaving == false else { return }
		let isLonger = view.bounds.height > (screen?.view().bounds.height ?? 0) + 1
		if isLonger { keepBackground() } else { view.backgroundColor = nil }
	}

	/// Paints what Lynx's background layer shows, for a screen that is leaving.
	func keepBackground() {
		view.backgroundColor = screen?.backgroundManager?.backgroundColor
	}
}

extension UIView {
	/// What the status bar covers, and in a free window of iPadOS its three buttons too. The page has it
	/// as `--safe-top`.
	var roomAtTop: CGFloat {
		guard #available(iOS 26, *), UIDevice.current.userInterfaceIdiom == .pad else { return safeAreaInsets.top }
		return edgeInsets(for: .safeArea(cornerAdaptation: .vertical)).top
	}

	/// The controller that shows this view, for another one that goes inside.
	var nearestController: UIViewController? {
		var responder: UIResponder? = self
		while let next = responder?.next {
			if let controller = next as? UIViewController { return controller }
			responder = next
		}
		return nil
	}
}

/// Neither lays out the screen inside: Lynx does, and sets its frame.
private final class ScreenFrame: UIView {
	override func layoutSubviews() {}
}

/// Holds the navigation controller, and tells the stack when it is in a window.
final class StackView: UIView {
	weak var stack: ScreenStack?

	override func didMoveToWindow() {
		super.didMoveToWindow()
		stack?.windowChanged()
	}

	override func layoutSubviews() {
		super.layoutSubviews()
		stack?.fill()
	}
}

/**
 The screens on top of each other. Svelte adds and removes `<native-screen>`s, and this makes a
 `UINavigationController` the same, so the system moves between them and handles swiping back.
 */
final class ScreenStack: LynxUI<StackView>, UINavigationControllerDelegate, UIGestureRecognizerDelegate {
	private let navigation = UINavigationController(navigationBarClass: ScreenBar.self, toolbarClass: nil)
	/// The screens the navigation controller has, as it was last told.
	private var shown: [Screen] = []
	var top: Screen? { shown.last }
	private var syncing = false

	override init(view: StackView?) {
		super.init(view: view)
		navigation.isNavigationBarHidden = true
		navigation.delegate = self
	}

	override func createView() -> StackView? {
		let stack = StackView()
		stack.stack = self
		navigation.view.frame = stack.bounds
		navigation.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		navigation.view.backgroundColor = .clear
		stack.addSubview(navigation.view)
		return stack
	}

	/// The controller is a child of the one that shows the page, as soon as there is one.
	fileprivate func windowChanged() {
		let stack = view()
		if stack.window != nil {
			if navigation.parent == nil, let host = stack.nearestController {
				host.addChild(navigation)
				navigation.view.frame = stack.bounds
				navigation.didMove(toParent: host)
				navigation.interactivePopGestureRecognizer?.delegate = self
				// iOS 26 also swipes back from anywhere on the screen. It follows the same rule.
				if #available(iOS 26, *) { navigation.interactiveContentPopGestureRecognizer?.delegate = self }
			}
			requestSync()
		} else if navigation.parent != nil {
			navigation.willMove(toParent: nil)
			navigation.removeFromParent()
		}
	}

	/// The screens go on under the keyboard, though their content ends above it.
	fileprivate func fill() {
		var frame = view().bounds
		frame.size.height += view().keyboardBelow
		guard navigation.view.frame != frame else { return }
		navigation.view.frame = frame
		navigation.view.layoutIfNeeded()
		for case let screen as ScreenController in navigation.viewControllers { screen.followBackground() }
	}

	// MARK: Svelte's side

	override func insertChild(_ child: LynxUI<UIView>, at index: Int) {
		// Not into the view: the navigation controller shows the screens.
		didInsertChild(child, at: index)
		requestSync()
	}

	override func willRemove(_ subComponent: LynxUI<UIView>) {
		(subComponent as? Screen)?.leave()
		requestSync()
	}

	/// Waits for the rest of the update: a link from outside adds several screens at once.
	private func requestSync() {
		guard !syncing else { return }
		syncing = true
		DispatchQueue.main.async { [self] in
			syncing = false
			sync()
		}
	}

	private func sync() {
		let wanted = children.compactMap { $0 as? Screen }
		guard view().window != nil, !wanted.isEmpty, !zip(wanted, shown).allSatisfy({ $0 === $1 }) || wanted.count != shown.count
		else { return }
		// A change is under way: UIKit takes one at a time.
		if let transition = navigation.transitionCoordinator {
			transition.animate(alongsideTransition: nil) { [self] _ in requestSync() }
			return
		}
		// Only a change of the top screen moves. When one below it goes, the top one stays as it is.
		let animate = !shown.isEmpty && wanted.last !== shown.last
		shown = wanted
		for (index, screen) in wanted.enumerated() {
			// Another screen can come under one that is open already, and then the system's button leads back.
			screen.controller.isFirst = index == 0
			header(in: screen)?.apply()
		}
		navigation.setViewControllers(wanted.map(\.controller), animated: animate)
		wanted.last?.controller.tintBar()
	}

	private func header(in ui: LynxUI<UIView>) -> ScreenHeader? {
		// A stack inside, as in tabs, has headers of its own.
		if ui.isKind(of: ScreenStack.self) { return nil }
		return ui as? ScreenHeader ?? ui.children.lazy.compactMap { ($0 as? LynxUI<UIView>).flatMap(self.header) }.first
	}

	// MARK: The user's side

	/// Runs when the user has left a screen for good, so a held back gesture does not count until
	/// the user lets go. What Svelte took away itself is no longer in `shown` by now.
	func navigationController(_ navigation: UINavigationController, didShow controller: UIViewController, animated: Bool) {
		let now = navigation.viewControllers.compactMap { ($0 as? ScreenController)?.screen }
		let gone = shown.filter { screen in !now.contains { $0 === screen } }
		guard !gone.isEmpty, !now.isEmpty else { return }
		shown = now
		for screen in gone.reversed() { screen.reportPopped() }
	}

	/// Moves what the two screens have in common. With nothing, and along with a finger, UIKit moves them.
	func navigationController(
		_ navigation: UINavigationController, animationControllerFor operation: UINavigationController.Operation,
		from old: UIViewController, to new: UIViewController
	) -> UIViewControllerAnimatedTransitioning? {
		var swipes = [navigation.interactivePopGestureRecognizer]
		if #available(iOS 26, *) { swipes.append(navigation.interactiveContentPopGestureRecognizer) }
		if swipes.contains(where: { [.began, .changed].contains($0?.state) }) { return nil }
		guard let old = (old as? ScreenController)?.screen, let new = (new as? ScreenController)?.screen else { return nil }
		return SharedMotion(from: old, to: new, opens: operation != .pop, under: navigation.navigationBar)
	}

	func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
		navigation.viewControllers.count > 1 && !BackHandler.isActive
	}

	func gestureRecognizer(
		_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
	) -> Bool { false }

	/// A list that still rolls takes every touch. It waits for a swipe from the edge to say no, as UIKit has it.
	func gestureRecognizer(
		_ gesture: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer
	) -> Bool {
		guard gesture === navigation.interactivePopGestureRecognizer, let scroll = other.view as? UIScrollView else { return false }
		return other === scroll.panGestureRecognizer
	}
}
