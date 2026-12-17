import Lynx
import UIKit

/**
 A menu on the left. It has two `<native-screen>`s: the page, and then the menu. Either the menu
 comes over the page, or, with `reveals`, the page slides away as a card and the menu is under it.
 It moves both itself, so they follow the finger, and tells Svelte where they end up.
 */
final class Drawer: LynxUI<DrawerView> {
	override func createView() -> DrawerView? {
		let view = DrawerView()
		view.onMove = { [weak self] open in
			guard let self else { return }
			updateTouch()
			context?.eventEmitter?.send(LynxDetailEvent(name: "moved", targetSign: sign, detail: ["open": open]))
		}
		view.onMotionChange = { [weak self] in self?.updateTouch() }
		view.onWindowChange = { [weak self] in self?.windowChanged() }
		return view
	}

	// MARK: What Svelte sets

	@objc(__lynx_prop_config__drawer_open)
	class func openConfig() -> [String] { ["open", "setOpen", "BOOL"] }

	@objc(__lynx_prop_config__drawer_can_drag)
	class func canDragConfig() -> [String] { ["can-drag", "setCanDrag", "BOOL"] }

	@objc(__lynx_prop_config__drawer_shrinks)
	class func shrinksConfig() -> [String] { ["shrinks", "setShrinks", "BOOL"] }

	@objc(__lynx_prop_config__drawer_reveals)
	class func revealsConfig() -> [String] { ["reveals", "setReveals", "BOOL"] }

	@objc(setReveals:requestReset:)
	func setReveals(_ value: Bool, requestReset: Bool) { view().reveals = value && !requestReset }

	@objc(setOpen:requestReset:)
	func setOpen(_ value: Bool, requestReset: Bool) {
		let open = value && !requestReset
		guard open != view().isOpen else { return }
		view().move(to: open, tells: false)
		updateTouch()
	}

	@objc(setCanDrag:requestReset:)
	func setCanDrag(_ value: Bool, requestReset: Bool) { view().canDrag = value || requestReset }

	@objc(setShrinks:requestReset:)
	func setShrinks(_ value: Bool, requestReset: Bool) { view().shrinks = value || requestReset }

	// MARK: The two screens

	private var screens: [Screen] { children.compactMap { $0 as? Screen } }

	override func insertChild(_ child: LynxUI<UIView>, at index: Int) {
		didInsertChild(child, at: index)
		let shown = screens
		if let page = shown.first { view().show(page.controller.view, in: view().page) }
		if shown.count > 1 { view().show(shown[1].controller.view, in: view().panel) }
		windowChanged()
		updateTouch()
	}

	override func willRemove(_ subComponent: LynxUI<UIView>) {
		guard let controller = (subComponent as? Screen)?.controller else { return }
		controller.willMove(toParent: nil)
		controller.view.removeFromSuperview()
		controller.removeFromParent()
	}

	/// The page has controllers of its own inside, so it needs one around it.
	private func windowChanged() {
		guard view().window != nil, let host = view().nearestController else { return }
		for screen in screens where screen.controller.parent == nil {
			host.addChild(screen.controller)
			screen.controller.didMove(toParent: host)
		}
	}

	override func layoutDidFinished() {
		super.layoutDidFinished()
		let shown = screens
		view().panelWidth = shown.count > 1 ? shown[1].frame.width : 0
	}

	/// Lynx finds what is under a finger itself, and does not know where the screens were moved.
	/// While they move neither takes one: a second tap next to the menu would open what is there.
	private func updateTouch() {
		for (index, screen) in screens.enumerated() {
			screen.takesTouches = !view().isMoving && view().isOpen == (index == 1)
		}
	}
}

final class DrawerView: UIView, UIGestureRecognizerDelegate {
	private static let shrink: CGFloat = 0.07
	private static let shade: CGFloat = 0.4
	private static let fast: CGFloat = 400
	/// How far the menu under the page lags behind it, and how little the page darkens.
	private static let lag: CGFloat = 0.12
	private static let veil: CGFloat = 0.06

	let page = UIView()
	let panel = UIView()
	private let dim = UIView()
	/// The shadow of the page when it is a card, which a view that clips cannot have itself.
	private let card = UIView()
	private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(dragged))
	private lazy var tap = UITapGestureRecognizer(target: self, action: #selector(tapped))

	var onMove: (Bool) -> Void = { _ in }
	var onMotionChange: () -> Void = {}
	var onWindowChange: () -> Void = {}
	var canDrag = true
	var shrinks = true { didSet { place() } }
	var reveals = false { didSet { if reveals != oldValue { order(); place() } } }
	var panelWidth: CGFloat = 0 { didSet { if panelWidth != oldValue { place() } } }

	/// Where it is, or where it is moving to.
	private(set) var isOpen = false
	/// How far it is open, from 0 to 1.
	private var position: CGFloat = 0 { didSet { place() } }
	private var startPosition: CGFloat = 0
	private var animator: UIViewPropertyAnimator? { didSet { onMotionChange() } }
	var isMoving: Bool { animator != nil }

	override init(frame: CGRect) {
		super.init(frame: frame)
		dim.backgroundColor = .black
		page.layer.cornerCurve = .continuous
		card.layer.cornerCurve = .continuous
		card.layer.shadowColor = UIColor.black.cgColor
		card.layer.shadowOpacity = 0.18
		card.layer.shadowRadius = 24
		card.backgroundColor = .systemBackground
		card.isUserInteractionEnabled = false
		dim.layer.cornerCurve = .continuous
		for view in [card, page, dim, panel] { addSubview(view) }
		pan.delegate = self
		addGestureRecognizer(pan)
		dim.addGestureRecognizer(tap)
		place()
	}

	required init?(coder: NSCoder) { nil }

	/// The menu is over everything, or under the page.
	private func order() {
		if reveals { sendSubviewToBack(panel) } else { bringSubviewToFront(panel) }
	}

	func show(_ view: UIView, in frame: UIView) {
		guard view.superview !== frame else { return }
		view.frame = frame.bounds
		view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		frame.addSubview(view)
	}

	override func didMoveToWindow() {
		super.didMoveToWindow()
		onWindowChange()
		updateReader()
	}

	/// VoiceOver stays in the open menu, and the gesture that goes back closes it.
	private func updateReader() {
		if isOpen, window != nil { ScreenReader.enter(panel) } else { ScreenReader.leave(panel) }
	}

	override func accessibilityPerformEscape() -> Bool {
		guard isOpen else { return false }
		move(to: false)
		return true
	}

	override func layoutSubviews() {
		super.layoutSubviews()
		for view in [card, page, dim, panel] {
			view.bounds = CGRect(origin: .zero, size: bounds.size)
			view.center = CGPoint(x: bounds.midX, y: bounds.midY)
		}
		place()
	}

	private func place() {
		card.isHidden = !reveals || !(position > 0 || isMoving)
		if reveals { return placeRevealed() }
		dim.transform = .identity
		dim.layer.cornerRadius = 0
		let scale = shrinks ? 1 - Self.shrink * position : 1
		page.transform = CGAffineTransform(scaleX: scale, y: scale)
		page.layer.cornerRadius = shrinks ? corners * position : 0
		dim.alpha = Self.shade * position
		panel.transform = CGAffineTransform(translationX: (position - 1) * panelWidth, y: 0)
		panel.alpha = 1
		// On its way to the end `position` is there already, and neither of these moves slowly.
		let isShown = position > 0 || isMoving
		page.clipsToBounds = shrinks && isShown
		panel.isHidden = !isShown
		page.accessibilityElementsHidden = isOpen
		panel.accessibilityElementsHidden = !isOpen
	}

	/// The page is a card that slides to the right, and the menu waits under it, a little behind.
	private func placeRevealed() {
		let isShown = position > 0 || isMoving
		let slide = CGAffineTransform(translationX: position * panelWidth, y: 0)
		for view in [card, page, dim] {
			view.transform = slide
			view.layer.cornerRadius = isShown ? corners : 0
		}
		page.clipsToBounds = isShown
		dim.clipsToBounds = true
		dim.alpha = Self.veil * position
		panel.transform = CGAffineTransform(translationX: (position - 1) * panelWidth * Self.lag, y: 0)
		panel.alpha = 0.4 + 0.6 * position
		panel.isHidden = !isShown
		page.accessibilityElementsHidden = isOpen
		panel.accessibilityElementsHidden = !isOpen
	}

	/// About as round as the corners of the phone. iOS does not tell, but one without a home button
	/// has room at the bottom.
	private var corners: CGFloat { (window?.safeAreaInsets.bottom ?? 0) > 0 ? 48 : 12 }

	/// The menu's frame is as wide as the page, and only the menu itself takes touches.
	override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
		if isMoving { return self }
		guard isOpen || position > 0 else { return page.hitTest(convert(point, to: page), with: event) ?? self }
		return point.x < position * panelWidth ? panel.hitTest(convert(point, to: panel), with: event) ?? self : dim
	}

	// MARK: Where it goes

	func move(to open: Bool, speed: CGFloat = 0, tells: Bool = true) {
		let changes = open != isOpen
		isOpen = open
		if changes, open { window?.endEditing(true) }
		settle(speed: speed)
		updateReader()
		if changes, tells { onMove(open) }
	}

	private func settle(speed: CGFloat = 0) {
		stop()
		let end: CGFloat = isOpen ? 1 : 0
		guard window != nil, panelWidth > 0, position != end else {
			position = end
			return
		}
		let left = (end - position) * panelWidth
		// With more speed than this the spring goes past the end, and shows what is behind the menu.
		let start = CGVector(dx: min(speed / left, 20), dy: 0)
		let timing = UISpringTimingParameters(dampingRatio: 1, initialVelocity: start)
		let animator = UIViewPropertyAnimator(duration: 0.35, timingParameters: timing)
		animator.addAnimations { [self] in position = end }
		animator.addCompletion { [weak self] where_ in
			guard let self, where_ == .end else { return }
			self.animator = nil
			place()
		}
		self.animator = animator
		place()
		animator.startAnimation()
	}

	/// Stops where it is now, for a finger that catches it on its way.
	private func stop() {
		guard let animator else { return }
		let moved = reveals ? page : panel
		let x = moved.layer.presentation()?.affineTransform().tx ?? moved.transform.tx
		self.animator = nil
		animator.stopAnimation(true)
		position = min(max((reveals ? 0 : 1) + x / max(panelWidth, 1), 0), 1)
	}

	// MARK: The finger

	@objc private func tapped() { move(to: false) }

	@objc private func dragged() {
		switch pan.state {
		case .began:
			stop()
			startPosition = position
			window?.endEditing(true)
		case .changed:
			position = min(max(startPosition + pan.translation(in: self).x / max(panelWidth, 1), 0), 1)
		case .ended:
			let speed = pan.velocity(in: self).x
			if abs(speed) > Self.fast { move(to: speed > 0, speed: speed) } else { move(to: position > 0.5) }
		case .cancelled, .failed: settle()
		default: break
		}
	}

	override func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
		guard gesture === pan else { return true }
		let speed = pan.velocity(in: self)
		guard abs(speed.x) > abs(speed.y) else { return false }
		if isMoving { return true }
		guard isOpen ? speed.x < 0 : canDrag && speed.x > 0 else { return false }
		return !handlesHorizontalDrag(at: pan.location(in: self), to: speed.x)
	}

	/// What scrolls sideways waits for the menu to say no. At its end it would only bounce.
	func gestureRecognizer(_ gesture: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
		guard gesture === pan, let scroll = other.view as? UIScrollView, other === scroll.panGestureRecognizer else { return false }
		return scroll.contentSize.width > scroll.bounds.width
	}

	/// Whether a control or a scroll view under the finger needs the drag.
	private func handlesHorizontalDrag(at point: CGPoint, to direction: CGFloat) -> Bool {
		var view = hitTest(point, with: nil)
		while let now = view, now !== self {
			if let slider = now as? SliderView, slider.isEnabled { return true }
			// SwiftUI's slider and toggle are these too, inside a host.
			if let control = now as? UIControl, control.isEnabled, now is UISlider || now is UISwitch { return true }
			if let scroll = now as? UIScrollView, scroll.isScrollEnabled {
				let end = scroll.contentSize.width + scroll.adjustedContentInset.right - scroll.bounds.width
				let x = scroll.contentOffset.x
				if direction > 0 ? x > -scroll.adjustedContentInset.left + 1 : x < end - 1 { return true }
			}
			view = now.superview
		}
		return false
	}
}
