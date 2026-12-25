import Lynx
import UIKit

/// The name that the renderer reads from an element's own style.
private let nameKey = "view-transition-name"

extension Screen {
	/// The elements of this screen that have a name. A stack inside, as in tabs, moves its own.
	fileprivate var named: [String: LynxUI<UIView>] {
		var found: [String: LynxUI<UIView>] = [:]
		func look(in ui: LynxUI<UIView>) {
			for case let child as LynxUI<UIView> in ui.children where !child.isKind(of: ScreenStack.self) {
				if let name = child.dataset[nameKey] as? String, !name.isEmpty, found[name] == nil { found[name] = child }
				look(in: child)
			}
		}
		look(in: self)
		return found
	}
}

/// Lynx draws an element's background, shadow and border next to its view, from back to front.
private func layers(of ui: LynxUI<UIView>) -> [CALayer] {
	let manager = ui.backgroundManager
	return [manager?.backgroundLayer, ui.view().layer, manager?.borderLayer].compactMap { $0 }
}

private func corners(of ui: LynxUI<UIView>) -> CGFloat { ui.backgroundManager?.borderRadius.topLeftX.val ?? 0 }

/// What the element looks like now.
private func picture(of ui: LynxUI<UIView>) -> UIImage {
	let own = ui.view().layer.frame
	return UIGraphicsImageRenderer(bounds: ui.view().bounds.insetBy(dx: -1, dy: -1)).image { renderer in
		let context = renderer.cgContext
		for layer in layers(of: ui) {
			context.saveGState()
			context.translateBy(x: layer.frame.minX - own.minX, y: layer.frame.minY - own.minY)
			layer.render(in: context)
			context.restoreGState()
		}
	}
}

/**
 Moves the elements that both screens have, by their `view-transition-name`, from one place to the
 other, while the rest of the screens fade. It is what a browser does with a view transition: pictures
 of both looks of an element are over the screens, one fading into the other.
 */
final class SharedMotion: NSObject, UIViewControllerAnimatedTransitioning {
	/// An element that moves.
	private final class Pair {
		let old: LynxUI<UIView>
		let new: LynxUI<UIView>
		let box = UIView()
		private let before = UIImageView()
		private let after = UIImageView()
		private let end: CGRect
		private let corners: CGFloat
		/// With one name, two pictures are the same one. The larger look of it is sharp in every size, so
		/// only that one shows, in corners that change with it. Fading would show both corners at once.
		private let isPicture: Bool
		/// Such a box changes its shape around what is in it.
		private let isBox: Bool
		/// Whether that box only gets longer or shorter. Its letters stay as they are then.
		private let isBar: Bool
		private let isNewLarger: Bool
		private let opacities: [(CALayer, Float)]

		init(old: LynxUI<UIView>, new: LynxUI<UIView>, start: CGRect, end: CGRect) {
			self.old = old
			self.new = new
			self.end = end
			opacities = (layers(of: old) + layers(of: new)).map { ($0, $0.opacity) }
			box.frame = start
			isPicture = old.tagName == "image" && new.tagName == "image"
			isBox = !isPicture && [old, new].allSatisfy { $0.backgroundManager?.backgroundColor?.cgColor.alpha == 1 }
			let (before, after) = (old.view().bounds.size, new.view().bounds.size)
			isBar = isBox && abs(before.height - after.height) < 0.25 * max(before.height, after.height)
			isNewLarger = after.width * after.height > before.width * before.height
			corners = Sveltynx.corners(of: new)
			self.before.image = picture(of: old)
			self.after.image = picture(of: new)
			for look in [self.before, self.after] { box.addSubview(look) }
			if isPicture || isBox {
				box.clipsToBounds = true
				box.layer.cornerRadius = Sveltynx.corners(of: old)
			}
			if isPicture {
				// The small one is there from the start, where the large one may still have to load.
				if !isNewLarger { box.bringSubviewToFront(self.before) }
			} else if isBox && isNewLarger {
				// The larger look fills the box all the time, and the smaller one comes or goes over it.
				box.bringSubviewToFront(self.before)
			} else {
				self.after.alpha = 0
			}
			place()
		}

		/// Its height follows its width, so that no letter is ever stretched. A picture fills the box.
		private func place() {
			for (look, ui) in [(before, old), (after, new)] {
				let size = ui.view().bounds.size
				guard size.width > 0, size.height > 0 else { continue }
				var scale = box.bounds.width / size.width
				if isBar {
					scale = box.bounds.height / size.height
					// A pixel is from rounding. It would move the letters of one look away from the other's.
					if abs(box.bounds.height - size.height) < 0.5 { scale = 1 }
				}
				if isPicture { scale = max(scale, box.bounds.height / size.height) }
				let fitted = CGSize(width: size.width * scale, height: size.height * scale)
				let origin = isPicture
					? CGPoint(x: (box.bounds.width - fitted.width) / 2, y: (box.bounds.height - fitted.height) / 2) : .zero
				// The picture has one point more around it.
				look.frame = CGRect(origin: origin, size: fitted).insetBy(dx: -scale, dy: -scale)
			}
		}

		/// Its own place on the screens stays empty meanwhile.
		func hide() { set { _ in 0 } }
		func release() { set { $0 } }

		private func set(_ opacity: (Float) -> Float) {
			CATransaction.begin()
			CATransaction.setDisableActions(true)
			for (layer, own) in opacities { layer.opacity = opacity(own) }
			CATransaction.commit()
		}

		func move() {
			box.frame = end
			if isPicture || isBox { box.layer.cornerRadius = corners }
			place()
		}

		/// The old one stays until the new one covers it, so what is behind never shows through.
		func fade(over duration: TimeInterval) {
			if isPicture { return }
			if isBox {
				let (look, opacity): (UIView, CGFloat) = isNewLarger ? (before, 0) : (after, 1)
				UIView.animate(withDuration: duration / 2, delay: 0, options: .curveLinear) { look.alpha = opacity }
				return
			}
			UIView.animate(withDuration: duration / 2, delay: 0, options: .curveLinear) { [after] in after.alpha = 1 }
			UIView.animate(withDuration: duration / 2, delay: duration / 4, options: .curveLinear) { [before] in before.alpha = 0 }
		}

		/// A picture from the network or the disk can come after the screen.
		func refresh() {
			// Without one around it all, the element would be on the screen for a frame.
			CATransaction.begin()
			release()
			after.image = picture(of: new)
			hide()
			CATransaction.commit()
		}
	}

	/// The one that UIKit has now.
	private(set) static weak var current: SharedMotion?

	private let from: Screen
	private let to: Screen
	private let opens: Bool

	/// Nil when the screens have nothing in common, and the phone moves them its own way.
	init?(from: Screen, to: Screen, opens: Bool) {
		guard !Set(from.named.keys).isDisjoint(with: to.named.keys) else { return nil }
		self.from = from
		self.to = to
		self.opens = opens
		super.init()
		Self.current = self
	}

	func transitionDuration(using context: UIViewControllerContextTransitioning?) -> TimeInterval { 0.35 }

	func animateTransition(using context: UIViewControllerContextTransitioning) {
		guard let old = context.view(forKey: .from), let new = context.view(forKey: .to),
			let controller = context.viewController(forKey: .to)
		else { return context.completeTransition(false) }
		// With a keyboard on its way, UIKit gets here inside its animation, or where none is allowed.
		let allowed = UIView.areAnimationsEnabled
		UIView.setAnimationsEnabled(false)
		defer { UIView.setAnimationsEnabled(allowed) }
		let host = context.containerView
		new.frame = context.finalFrame(for: controller)
		if opens { host.addSubview(new) } else { host.insertSubview(new, belowSubview: old) }
		host.layoutIfNeeded()

		let olds = from.named
		let pairs = to.named.compactMap { name, after -> Pair? in
			guard let before = olds[name] else { return nil }
			let start = before.view().convert(before.view().bounds, to: host)
			let end = after.view().convert(after.view().bounds, to: host)
			// Scrolled out of sight, so there is nothing to come from.
			guard !start.isEmpty, !end.isEmpty, start.intersects(host.bounds) else { return nil }
			return Pair(old: before, new: after, start: start, end: end)
		}
		for pair in pairs {
			pair.hide()
			host.addSubview(pair.box)
		}

		let duration = transitionDuration(using: context)
		let top = opens ? new : old
		top.alpha = opens ? 0 : 1
		UIView.setAnimationsEnabled(true)
		UIView.animate(withDuration: duration * 0.45, delay: 0, options: .curveLinear) { top.alpha = self.opens ? 1 : 0 }
		for pair in pairs { pair.fade(over: duration) }
		for part in [0.1, 0.25, 0.4] {
			DispatchQueue.main.asyncAfter(deadline: .now() + duration * part) { [weak self] in
				if self?.isMoving == true { for pair in pairs { pair.refresh() } }
			}
		}
		isMoving = true
		// The kit's `web.css` has the same for a website, and Android's `SharedMotion` too.
		let curve = UICubicTimingParameters(controlPoint1: CGPoint(x: 0.2, y: 0), controlPoint2: CGPoint(x: 0, y: 1))
		let animator = UIViewPropertyAnimator(duration: duration, timingParameters: curve)
		// With nothing to move it would end at once, though the screens still have to fade.
		let clock = UIView()
		host.addSubview(clock)
		animator.addAnimations {
			clock.center.x += 1
			for pair in pairs { pair.move() }
		}
		animator.addCompletion { [self] _ in
			isMoving = false
			clock.removeFromSuperview()
			for pair in pairs {
				pair.release()
				pair.box.removeFromSuperview()
			}
			top.alpha = 1
			context.completeTransition(!context.transitionWasCancelled)
		}
		animator.startAnimation()
	}

	private var isMoving = false
}
