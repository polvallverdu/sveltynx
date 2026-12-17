import Lynx
import UIKit

/// While it is on the page, going back sends `back` instead. A dialog closes with it.
///
/// An iPhone has no back button, so going back is the swipe from the left edge. While a handler
/// is there the screens do not swipe, and the edge sends `back` to the last handler.
final class BackHandler: LynxUI<BackView> {
	private static var handlers: [BackHandler] = []
	private static weak var edge: UIScreenEdgePanGestureRecognizer?
	private static let recognizer = EdgeSwipe()

	static var isActive: Bool { !handlers.isEmpty }

	override func createView() -> BackView? {
		let view = BackView()
		view.handler = self
		return view
	}

	fileprivate func attached(_ window: UIWindow?) {
		BackHandler.handlers.removeAll { $0 === self }
		if let window {
			BackHandler.handlers.append(self)
			BackHandler.recognizer.add(to: window)
		}
		if BackHandler.handlers.isEmpty { BackHandler.recognizer.remove() }
	}

	/// Gives false if nothing on the page wants it.
	@discardableResult
	static func back() -> Bool {
		guard let handler = handlers.last else { return false }
		handler.context?.eventEmitter?.send(LynxDetailEvent(name: "back", targetSign: handler.sign, detail: nil))
		return true
	}
}

final class BackView: UIView {
	weak var handler: BackHandler?

	override func didMoveToWindow() {
		super.didMoveToWindow()
		handler?.attached(window)
	}
}

/// The swipe from the left edge, on the whole window, that does not take the touches from the page.
private final class EdgeSwipe: NSObject, UIGestureRecognizerDelegate {
	private var gesture: UIScreenEdgePanGestureRecognizer?

	func add(to window: UIWindow) {
		guard gesture == nil else { return }
		let gesture = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(swiped))
		gesture.edges = .left
		gesture.cancelsTouchesInView = false
		gesture.delegate = self
		window.addGestureRecognizer(gesture)
		self.gesture = gesture
	}

	func remove() {
		gesture?.view?.removeGestureRecognizer(gesture!)
		gesture = nil
	}

	@objc private func swiped(_ gesture: UIScreenEdgePanGestureRecognizer) {
		guard gesture.state == .ended else { return }
		let moved = gesture.translation(in: gesture.view).x
		let speed = gesture.velocity(in: gesture.view).x
		if moved > 60 || speed > 600 { BackHandler.back() }
	}

	func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
		true
	}
}
