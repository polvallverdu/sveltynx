import Lynx
import UIKit

/**
 Fits the page to the keyboard, as UIKit's own apps do.

 Lynx lays the page out above the keyboard, so what is pinned to its end stays in sight. But the
 keyboard is see-through since iOS 26: the screens and what scrolls in them are drawn on under it.
 Lynx puts everything at its new place at once. What moved goes there along with the keyboard, in
 the keyboard's own animation.
 */
final class Keyboard {
	private weak var controller: SveltynxViewController?
	/// How much of the page the keyboard covers.
	private(set) var height: CGFloat = 0

	/// The top of the keyboard, also while a finger drags it down.
	private let tracker = SizeTracker()
	/// Moves with the keyboard, only to tell how the keyboard moves.
	private let probe = UIView()
	private var motion: CABasicAnimation?
	private var movesUntil: CFTimeInterval = 0
	private var before: [ObjectIdentifier: Place] = [:]
	private var width: CGFloat = 0
	private var loop: CFRunLoopObserver?

	private var uncut: [UIView] = []
	private var scrolls: [ObjectIdentifier: Underlay] = [:]
	/// Scroll views that showed their end when the keyboard came, such as a chat. They keep to it.
	private var atEnd: [UIScrollView] = []
	private var mustReveal = false
	private var count = 0
	/// The screen that slides away together with the keyboard, as it was with the keyboard open.
	private var picture: UIView?

	private struct Place {
		let layer: CALayer
		let parent: ObjectIdentifier?
		let position: CGPoint
		let bounds: CGRect
		let isScrolling: Bool
	}

	init(_ controller: SveltynxViewController) {
		self.controller = controller
		let page: UIView = controller.view
		for view in [tracker, probe] {
			view.isUserInteractionEnabled = false
			view.isAccessibilityElement = false
			view.alpha = 0
			page.insertSubview(view, at: 0)
		}
		probe.frame = CGRect(x: 0, y: 0, width: 1, height: 1)
		tracker.translatesAutoresizingMaskIntoConstraints = false
		NSLayoutConstraint.activate([
			tracker.topAnchor.constraint(equalTo: page.keyboardLayoutGuide.topAnchor),
			tracker.bottomAnchor.constraint(equalTo: page.bottomAnchor),
			tracker.leadingAnchor.constraint(equalTo: page.leadingAnchor),
			tracker.widthAnchor.constraint(equalToConstant: 1),
		])
		tracker.moved = { [weak self] in self?.guideMoved() }
		let center = NotificationCenter.default
		for name in [UIResponder.keyboardWillChangeFrameNotification, UIResponder.keyboardWillHideNotification] {
			center.addObserver(self, selector: #selector(willChange), name: name, object: nil)
		}
		for name in [
			UITextField.textDidBeginEditingNotification, UITextView.textDidBeginEditingNotification,
			UITextField.textDidChangeNotification, UITextView.textDidChangeNotification,
		] {
			center.addObserver(self, selector: #selector(edited), name: name, object: nil)
		}
	}

	deinit {
		NotificationCenter.default.removeObserver(self)
		if let loop { CFRunLoopRemoveObserver(CFRunLoopGetMain(), loop, .commonModes) }
	}

	// MARK: What the keyboard does

	@objc private func willChange(_ note: Notification) {
		guard let page = controller?.view, let window = page.window, let info = note.userInfo else { return }
		// Another app beside this one has the keyboard.
		if info[UIResponder.keyboardIsLocalUserInfoKey] as? Bool == false, height == 0 { return }
		let end = (info[UIResponder.keyboardFrameEndUserInfoKey] as? CGRect) ?? .zero
		let frame = window.convert(end, from: window.screen.coordinateSpace)
		// One that floats, or is split, covers the page here and there. It takes no room.
		let isDocked = frame.maxY >= window.bounds.maxY - 1 && frame.width >= window.bounds.width - 1
		let hides = note.name == UIResponder.keyboardWillHideNotification || !isDocked
		let next = hides ? 0 : max(0, page.bounds.maxY - page.convert(frame, from: window).minY)
		guard next != height else { return }
		let duration = info[UIResponder.keyboardAnimationDurationUserInfoKey] as? Double ?? 0
		let curve = info[UIResponder.keyboardAnimationCurveUserInfoKey] as? UInt ?? 7
		// Elements that move by themselves would be in the picture too.
		let isSliding = picture != nil || SharedMotion.current != nil || (next == 0 && keepPicture())
		change(to: next) { move in
			// The keyboard goes sideways with its screen, and the other screen has never had it.
			guard duration > 0, !isSliding else { return }
			UIView.animate(withDuration: duration, delay: 0, options: .init(rawValue: curve << 16), animations: move)
		}
		// The user did not finish the swipe back. Svelte needs a moment to lay out the page as it was.
		if next > 0, picture != nil { dropPicture(after: 0.1) }
	}

	/// Covers a screen that is on its way out with a picture of itself, as its page falls down now.
	private func keepPicture() -> Bool {
		func transition(_ parent: UIViewController) -> UIViewControllerTransitionCoordinator? {
			parent.children.lazy.compactMap { $0.transitionCoordinator ?? transition($0) }.first
		}
		guard let controller, let coordinator = transition(controller),
			let screen = coordinator.view(forKey: .from) ?? coordinator.viewController(forKey: .from)?.viewIfLoaded,
			let picture = screen.snapshotView(afterScreenUpdates: false)
		else { return false }
		picture.isUserInteractionEnabled = false
		screen.addSubview(picture)
		self.picture = picture
		coordinator.animate(alongsideTransition: nil) { [weak self] in
			// The keyboard comes back by itself after a swipe that was not finished.
			self?.dropPicture(after: $0.isCancelled ? 0.6 : 0)
		}
		return true
	}

	private func dropPicture(after delay: TimeInterval) {
		DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self, weak picture] in
			picture?.removeFromSuperview()
			if self?.picture === picture { self?.picture = nil }
		}
	}

	private func guideMoved() {
		guard height > 0, let page = controller?.view else { return }
		let covered = tracker.bounds.height
		let next = covered <= page.safeAreaInsets.bottom + 1 ? 0 : covered
		if scrolls.values.contains(where: { $0.scroll?.isTracking == true }) {
			// The guide rests on the home indicator. The keyboard is only gone once the finger lets go.
			guard covered > 0, covered != height else { return }
			height = covered
			controller?.keyboardMoved(isNew: false)
			drawUnder()
		} else if next != height, UIView.inheritedAnimationDuration > 0 {
			change(to: next) { $0() }
		}
	}

	private func change(to next: CGFloat, animate: (@escaping () -> Void) -> Void) {
		guard let page = controller?.view else { return }
		page.layoutIfNeeded()
		before = places()
		width = page.bounds.width
		probe.layer.removeAllAnimations()
		animate { [probe] in probe.center.y = probe.center.y > 50 ? 0 : 100 }
		motion = probe.layer.animation(forKey: "position") as? CABasicAnimation
		if next > height { atEnd = visibleScrolls().filter(\.isAtEnd) }
		let isNew = (next > 0) != (height > 0)
		height = next
		mustReveal = next > 0
		follow(for: motion?.duration ?? 0.1)
		// UIKit tells of the keyboard inside an animation of its own, which would move some of it twice.
		UIView.performWithoutAnimation { controller?.keyboardMoved(isNew: isNew) }
		// UIKit commits before this turn of the run loop ends. The page must not be seen at its new place first.
		step()
	}

	@objc private func edited(_ note: Notification) {
		guard height > 0, let field = note.object as? UIView, let page = controller?.view, field.isDescendant(of: page) else { return }
		mustReveal = true
		if CACurrentMediaTime() > movesUntil {
			before = places()
			width = page.bounds.width
			UIView.animate(withDuration: 0.25) { [probe] in probe.center.y = probe.center.y > 50 ? 0 : 100 }
			motion = probe.layer.animation(forKey: "position") as? CABasicAnimation
		}
		follow(for: 0.25)
	}

	// MARK: Moving along

	/// Looks at the page before each frame. Svelte answers a moment later, when it takes away the
	/// tabs or the space for the home indicator, and that has to move too.
	private func follow(for duration: CFTimeInterval) {
		movesUntil = max(movesUntil, CACurrentMediaTime() + duration + 0.1)
		guard loop == nil else { return }
		// Core Animation commits at 2,000,000.
		loop = CFRunLoopObserverCreateWithHandler(nil, CFRunLoopActivity.beforeWaiting.rawValue, true, 1_999_000) { [weak self] _, _ in
			self?.step()
		}
		CFRunLoopAddObserver(CFRunLoopGetMain(), loop, .commonModes)
		DispatchQueue.main.asyncAfter(deadline: .now() + duration + 0.12) { [weak self] in self?.settle() }
	}

	private func settle() {
		let left = movesUntil - CACurrentMediaTime()
		if left > 0 {
			DispatchQueue.main.asyncAfter(deadline: .now() + left + 0.01) { [weak self] in self?.settle() }
			return
		}
		step()
		if let loop { CFRunLoopRemoveObserver(CFRunLoopGetMain(), loop, .commonModes) }
		loop = nil
		before = [:]
		atEnd = []
		if height == 0 { cutAgain() }
	}

	private func step() {
		guard let page = controller?.view else { return }
		UIView.performWithoutAnimation {
			page.layoutIfNeeded()
			drawUnder()
			for scroll in atEnd where height > 0 && !scroll.isTracking { scroll.contentOffset.y = scroll.endOffset }
			if mustReveal { reveal() }
		}
		let now = places()
		defer { before = now }
		// The phone was turned, which has a movement of its own.
		guard let motion, page.bounds.width == width else {
			width = page.bounds.width
			return
		}
		for (id, place) in now {
			guard let old = before[id], old.parent == place.parent else { continue }
			let layer = place.layer
			add(motion, to: layer, "position", CGPoint(x: old.position.x - place.position.x, y: old.position.y - place.position.y))
			let size = CGSize(width: old.bounds.width - place.bounds.width, height: old.bounds.height - place.bounds.height)
			if abs(size.width) > 0.2 || abs(size.height) > 0.2 {
				add(motion, to: layer, "bounds.size", NSValue(cgSize: size), NSValue(cgSize: .zero))
			}
			if place.isScrolling {
				add(motion, to: layer, "bounds.origin", CGPoint(x: old.bounds.minX - place.bounds.minX, y: old.bounds.minY - place.bounds.minY))
			}
		}
	}

	private func add(_ motion: CABasicAnimation, to layer: CALayer, _ key: String, _ distance: CGPoint) {
		guard abs(distance.x) > 0.2 || abs(distance.y) > 0.2 else { return }
		add(motion, to: layer, key, NSValue(cgPoint: distance), NSValue(cgPoint: .zero))
	}

	private func add(_ motion: CABasicAnimation, to layer: CALayer, _ key: String, _ from: NSValue, _ to: NSValue) {
		let copy = Self.alike(motion)
		copy.keyPath = key
		copy.fromValue = from
		copy.toValue = to
		copy.isAdditive = true
		// Each has a name of its own, as the next one adds to those that still run.
		count += 1
		layer.add(copy, forKey: "sveltynx.keyboard.\(count)")
	}

	/// The same movement, without what UIKit keeps in its own.
	private static func alike(_ motion: CABasicAnimation) -> CABasicAnimation {
		let copy: CABasicAnimation
		if let spring = motion as? CASpringAnimation {
			let same = CASpringAnimation()
			same.mass = spring.mass
			same.stiffness = spring.stiffness
			same.damping = spring.damping
			same.initialVelocity = spring.initialVelocity
			copy = same
		} else {
			copy = CABasicAnimation()
		}
		copy.duration = motion.duration
		copy.timingFunction = motion.timingFunction
		if #available(iOS 15, *) { copy.preferredFrameRateRange = motion.preferredFrameRateRange }
		return copy
	}

	/// Where everything of the page is, without what a text field has inside.
	private func places() -> [ObjectIdentifier: Place] {
		var found: [ObjectIdentifier: Place] = [:]
		func look(_ layer: CALayer) {
			let view = layer.delegate as? UIView
			let scroll = view as? UIScrollView
			let isMoving = scroll.map { $0.isTracking || $0.isDecelerating } ?? false
			found[ObjectIdentifier(layer)] = Place(
				layer: layer, parent: layer.superlayer.map(ObjectIdentifier.init), position: layer.position, bounds: layer.bounds,
				isScrolling: scroll != nil && !isMoving)
			if let mask = layer.mask, scrolls[ObjectIdentifier(layer)] != nil, !isMoving {
				found[ObjectIdentifier(mask)] = Place(
					layer: mask, parent: ObjectIdentifier(layer), position: mask.position, bounds: mask.bounds, isScrolling: false)
			}
			if view is UITextInput || layer is CAMetalLayer { return }
			layer.sublayers?.forEach(look)
		}
		if let page = controller?.pageView { look(page.layer) }
		return found
	}

	// MARK: Under the keyboard

	private func visibleScrolls() -> [UIScrollView] {
		var found: [UIScrollView] = []
		func look(_ view: UIView) {
			if view.isHidden || view is UITextInput { return }
			if let scroll = view as? UIScrollView { return found.append(scroll) }
			view.subviews.forEach(look)
		}
		if let page = controller?.pageView { look(page) }
		return found
	}

	/// Whatever reaches the end of the page is not cut off there, and a scroll view shows what comes next.
	private func drawUnder() {
		guard height > 0, let screen = controller?.view, let page = controller?.pageView else { return }
		let end = screen.bounds.maxY - height
		func look(_ view: UIView) {
			if view.isHidden || view is UITextInput { return }
			let bottom = view.convert(view.bounds, to: screen).maxY
			let isPageEnd = abs(bottom - end) < 1
			if let scroll = view as? UIScrollView {
				follow(scroll, above: end - bottom, isPageEnd: isPageEnd)
				return
			}
			if isPageEnd, view.clipsToBounds {
				view.clipsToBounds = false
				uncut.append(view)
			}
			view.subviews.forEach(look)
		}
		look(page)
	}

	private func follow(_ scroll: UIScrollView, above: CGFloat, isPageEnd: Bool) {
		let id = ObjectIdentifier(scroll.layer)
		if scrolls[id] == nil {
			// One that goes sideways has nothing below.
			guard scroll.contentSize.height > scroll.bounds.height + 1 || scroll.alwaysBounceVertical else { return }
			scrolls[id] = Underlay(scroll)
		}
		scrolls[id]?.update(isPageEnd: isPageEnd)
		// A field between the scroll view and the keyboard belongs to the keyboard: a finger on it drags both.
		if #available(iOS 17, *), above > 0, above < 200 {
			controller?.view.keyboardLayoutGuide.keyboardDismissPadding = above
		}
	}

	private func cutAgain() {
		for view in uncut { view.clipsToBounds = true }
		uncut = []
		for scroll in scrolls.values { scroll.remove() }
		scrolls = [:]
		if #available(iOS 17, *) { controller?.view.keyboardLayoutGuide.keyboardDismissPadding = 0 }
	}

	// MARK: The cursor

	/// Scrolls the field and its cursor into sight, and no further.
	private func reveal() {
		guard let page = controller?.pageView, let field = page.firstResponder else { return }
		mustReveal = false
		var target = field.bounds
		if let text = field as? UITextInput, let range = text.selectedTextRange {
			let caret = text.caretRect(for: range.end)
			// A long text does not fit, so its cursor counts.
			if caret.minY.isFinite, !caret.isEmpty, field.bounds.height > 120 { target = caret }
		}
		target = target.insetBy(dx: 0, dy: -12)
		var around = field.superview
		while let now = around, now !== page {
			if let scroll = now as? UIScrollView, !scroll.isTracking, scroll.contentSize.height > scroll.bounds.height {
				let inside = field.convert(target, to: scroll)
				let top = scroll.bounds.minY + scroll.adjustedContentInset.top
				var y = scroll.contentOffset.y
				if inside.maxY > scroll.bounds.maxY { y += inside.maxY - scroll.bounds.maxY }
				if inside.minY < top { y -= top - inside.minY }
				y = min(max(y, -scroll.adjustedContentInset.top), max(scroll.endOffset, -scroll.adjustedContentInset.top))
				if abs(y - scroll.contentOffset.y) > 0.5 { scroll.contentOffset.y = y }
			}
			around = now.superview
		}
	}
}

/// A scroll view while the keyboard is open.
private final class Underlay {
	weak var scroll: UIScrollView?
	private let edge = CALayer()
	private var scrolling: NSKeyValueObservation?
	private let cut: Bool
	private let dismissMode: UIScrollView.KeyboardDismissMode

	init(_ scroll: UIScrollView) {
		self.scroll = scroll
		cut = scroll.clipsToBounds
		dismissMode = scroll.keyboardDismissMode
		scroll.keyboardDismissMode = .interactive
		edge.backgroundColor = UIColor.black.cgColor
	}

	func update(isPageEnd: Bool) {
		guard let scroll else { return }
		guard isPageEnd else { return }
		// Another mask is a fading edge, which ends where the element does.
		guard scroll.layer.mask == nil || scroll.layer.mask === edge else { return }
		if scrolling == nil {
			scroll.clipsToBounds = false
			scroll.layer.mask = edge
			// The mask is in the coordinates that a scroll view moves.
			scrolling = scroll.observe(\.contentOffset) { [weak self] _, _ in self?.place() }
		}
		scroll.clipsToBounds = false
		place()
	}

	/// The top and the sides are still cut off. The screen ends what is below.
	private func place() {
		guard let scroll else { return }
		var frame = scroll.bounds
		frame.size.height = 4000
		guard edge.frame != frame else { return }
		CATransaction.begin()
		CATransaction.setDisableActions(true)
		edge.frame = frame
		CATransaction.commit()
	}

	func remove() {
		scrolling = nil
		guard let scroll else { return }
		scroll.keyboardDismissMode = dismissMode
		if scroll.layer.mask === edge {
			scroll.layer.mask = nil
			scroll.clipsToBounds = cut
		}
	}
}

/// Says when its size changes, for what only a layout guide knows, such as the keyboard's place.
final class SizeTracker: UIView {
	var moved: (() -> Void)?

	override func layoutSubviews() {
		super.layoutSubviews()
		moved?()
	}
}

/// Lynx's page. Lynx ends the editing as soon as a finger comes down beside the field, so nobody
/// could scroll with the keyboard open. Here a tap does that, and a scroll view drags the keyboard down.
final class PageView: LynxView, UIGestureRecognizerDelegate {
	private lazy var tap: UITapGestureRecognizer = {
		let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
		tap.cancelsTouchesInView = false
		tap.delaysTouchesEnded = false
		tap.delegate = self
		return tap
	}()
	private var touchEnds = false

	override func didMoveToWindow() {
		super.didMoveToWindow()
		if tap.view == nil { addGestureRecognizer(tap) }
	}

	override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
		touchEnds = false
		return super.hitTest(point, with: event)
	}

	/// Only Lynx's touches call this on the page itself.
	override func endEditing(_ force: Bool) -> Bool {
		touchEnds = true
		return false
	}

	@objc private func tapped() {
		// Lynx says so in the next turn of the main queue.
		if touchEnds { _ = super.endEditing(true) }
		touchEnds = false
	}

	override func gestureRecognizerShouldBegin(_ gesture: UIGestureRecognizer) -> Bool {
		gesture === tap || super.gestureRecognizerShouldBegin(gesture)
	}

	func gestureRecognizer(
		_ gesture: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
	) -> Bool { gesture === tap }
}

extension UIScrollView {
	var endOffset: CGFloat { max(contentSize.height + adjustedContentInset.bottom - bounds.height, -adjustedContentInset.top) }
	/// Whether it can scroll and shows its last line.
	fileprivate var isAtEnd: Bool {
		contentSize.height > bounds.height + 1 && !isTracking && contentOffset.y >= endOffset - 2
	}
}

extension UIView {
	fileprivate var firstResponder: UIView? {
		if isFirstResponder { return self }
		return subviews.lazy.compactMap(\.firstResponder).first
	}

	/// The controller of the whole page.
	var pageController: SveltynxViewController? {
		var responder: UIResponder? = self
		while let now = responder, !(now is SveltynxViewController) { responder = now.next }
		return responder as? SveltynxViewController
	}

	/// How much of the keyboard is right under this view. Zero if the view ends before the page does.
	var keyboardBelow: CGFloat {
		guard let page = pageController, let height = page.keyboard?.height, height > 0 else { return 0 }
		let end = convert(bounds, to: page.view).maxY
		return abs(end - (page.view.bounds.maxY - height)) < 1 ? height : 0
	}
}

/// Lynx's `<scroll-view>`, which also knows the space that a large title takes from it.
final class ScrollElement: LynxUIScroller {
	override func frameDidChange() {
		let offset = view().contentOffset
		super.frameDidChange()
		let top = view().adjustedContentInset.top
		guard top > 0, offset.y < 0 else { return }
		view().contentOffset.y = max(offset.y, -top)
	}
}
