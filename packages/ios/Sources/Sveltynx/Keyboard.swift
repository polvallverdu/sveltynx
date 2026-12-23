import Lynx
import UIKit

/*
 The page ends above the keyboard, so nothing that the user needs is behind it. But the keyboard is
 see-through since iOS 26, and what a page shows goes on under it, as in Apple's own apps. So the
 screens and what scrolls in them are drawn further down than Lynx lays them out.
 */

extension UIView {
	/// How much of the keyboard is right under this view. Zero if the view ends before the page does.
	var keyboardBelow: CGFloat {
		var responder: UIResponder? = self
		while let now = responder, !(now is SveltynxViewController) { responder = now.next }
		guard let page = responder as? SveltynxViewController, page.keyboardHeight > 0 else { return 0 }
		let end = convert(bounds, to: page.view).maxY
		return abs(end - (page.view.bounds.maxY - page.keyboardHeight)) < 1 ? page.keyboardHeight : 0
	}
}

/// Lynx's `<scroll-view>`. While the keyboard is open, what comes below its end is not cut off.
final class ScrollElement: LynxUIScroller {
	private let edge = CALayer()
	private var below: CGFloat = 0
	private var scrolling: NSKeyValueObservation?

	override func frameDidChange() {
		super.frameDidChange()
		// The elements around it get their new frames in the same update.
		DispatchQueue.main.async { [weak self] in self?.followKeyboard() }
	}

	private func followKeyboard() {
		let scroll: UIScrollView = view()
		let now = enableScrollY ? scroll.keyboardBelow : 0
		// Another mask is a fading edge, which ends where the element does.
		guard now != below, scroll.layer.mask == nil || scroll.layer.mask === edge else { return }
		below = now
		if now > 0 {
			edge.backgroundColor = UIColor.black.cgColor
			scroll.layer.mask = edge
			scroll.clipsToBounds = false
			cut(scroll)
			// A scroll view moves its own coordinates, and the mask is in them.
			scrolling = scroll.observe(\.contentOffset) { [weak self] scroll, _ in self?.cut(scroll) }
		} else {
			scrolling = nil
			scroll.layer.mask = nil
			scroll.clipsToBounds = true
		}
	}

	/// Still cuts off the top and the sides.
	private func cut(_ scroll: UIScrollView) {
		CATransaction.begin()
		CATransaction.setDisableActions(true)
		var frame = scroll.bounds
		frame.size.height += below
		edge.frame = frame
		CATransaction.commit()
	}
}
