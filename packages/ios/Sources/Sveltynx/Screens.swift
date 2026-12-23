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
	private var isLeaving = false
	private var removed: [(child: LynxUI<UIView>, index: Int)] = []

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
		// Lynx can remove a child with a z-index separately from its screen, in the same update.
		if let index = view().subviews.firstIndex(of: child.view()) {
			if isLeaving {
				child.detachManagedLayersFromView()
				return
			}
			if removed.isEmpty {
				DispatchQueue.main.async { [weak self] in self?.removed.removeAll() }
			}
			removed.append((child, index))
		}
		super.willRemove(child)
	}

	/// Keeps the outgoing screen whole while UIKit animates it.
	func leave() {
		isLeaving = true
		controller.keepBackground()
		let content = view()
		for (child, index) in removed.reversed() where child.view().superview == nil {
			content.insertSubview(child.view(), at: min(index, content.subviews.count))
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

	override func loadView() { view = ScreenFrame() }

	override func viewDidLoad() {
		super.viewDidLoad()
		guard let content = screen?.view() else { return }
		content.removeFromSuperview()
		view.addSubview(content)
		screen?.backgroundManager?.applyEffect(true)
	}

	/// What Lynx's background layer shows, if that is not see-through.
	var background: UIColor? {
		guard let color = screen?.backgroundManager?.backgroundColor, color.cgColor.alpha > 0 else { return nil }
		return color
	}

	/// Paints the background on the view itself, for a screen that is leaving.
	func keepBackground() { view.backgroundColor = background }

	/// The screen that the user looks at. A tab has screens of its own, inside another one.
	static func visible(in controller: UIViewController) -> ScreenController? {
		for child in controller.children.reversed() {
			let top = (child as? UINavigationController)?.topViewController ?? child
			guard top.viewIfLoaded?.isOnScreen == true else { continue }
			if let screen = visible(in: top) ?? (top as? ScreenController) { return screen }
		}
		return nil
	}
}

extension UIView {
	/// Whether it is in a window, and nothing around it is hidden.
	fileprivate var isOnScreen: Bool {
		guard window != nil else { return false }
		return sequence(first: self, next: \.superview).allSatisfy { !$0.isHidden && $0.alpha > 0 }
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
}

/**
 The screens on top of each other. Svelte adds and removes `<native-screen>`s, and this makes a
 `UINavigationController` the same, so the system moves between them and handles swiping back.
 */
final class ScreenStack: LynxUI<StackView>, UINavigationControllerDelegate, UIGestureRecognizerDelegate {
	private let navigation = UINavigationController()
	/// The screens the navigation controller has, as it was last told.
	private var shown: [Screen] = []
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
		navigation.setViewControllers(wanted.map(\.controller), animated: animate)
	}

	// MARK: The user's side

	/// Each screen says whether it has the bar, so it comes and goes with the screen.
	func navigationController(_ navigation: UINavigationController, willShow controller: UIViewController, animated: Bool) {
		let shown = (controller as? ScreenController)?.showsHeader ?? false
		navigation.setNavigationBarHidden(!shown, animated: animated)
		(controller as? ScreenController)?.followScroll()
	}

	/// Runs when the user has left a screen for good, so a held back gesture does not count until
	/// the user lets go. What Svelte took away itself is no longer in `shown` by now.
	func navigationController(_ navigation: UINavigationController, didShow controller: UIViewController, animated: Bool) {
		let now = navigation.viewControllers.compactMap { ($0 as? ScreenController)?.screen }
		let gone = shown.filter { screen in !now.contains { $0 === screen } }
		guard !gone.isEmpty, !now.isEmpty else { return }
		shown = now
		for screen in gone.reversed() { screen.reportPopped() }
	}

	func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
		navigation.viewControllers.count > 1 && !BackHandler.isActive
	}

	func gestureRecognizer(
		_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
	) -> Bool { false }
}
