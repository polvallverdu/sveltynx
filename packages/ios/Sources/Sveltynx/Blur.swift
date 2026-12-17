import Lynx
import UIKit

/// A view that blurs what is behind it, as `backdrop-filter` does on the web: Lynx has none.
/// Its background color is the tint over the blur.
final class Blur: LynxUI<BlurView> {
	override func createView() -> BlurView? { BlurView() }

	@objc(__lynx_props_group_config__blur)
	class func blurConfig() -> [[String]] {
		[
			["radius", "setRadius", "CGFloat"],
			["background-color", "setTint", "UIColor*"],
		]
	}

	@objc(setRadius:requestReset:)
	func setRadius(_ radius: CGFloat, requestReset: Bool) { view().radius = requestReset ? 20 : radius }

	@objc(setTint:requestReset:)
	func setTint(_ color: UIColor?, requestReset: Bool) { view().tint.backgroundColor = requestReset ? nil : color }
}

final class BlurView: UIView {
	private let effect = UIVisualEffectView(effect: nil)
	private var animator: UIViewPropertyAnimator?
	let tint = UIView()

	/// How much blur, in the pixels of CSS. The system's own blur is the most there is.
	var radius: CGFloat = 20 {
		didSet { if radius != oldValue { apply() } }
	}

	override init(frame: CGRect) {
		super.init(frame: frame)
		effect.isUserInteractionEnabled = false
		tint.isUserInteractionEnabled = false
		addSubview(effect)
		addSubview(tint)
		apply()
	}

	@available(*, unavailable)
	required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

	deinit { animator?.stopAnimation(true) }

	/// A stopped animation toward the full blur is the only way to have less of it.
	private func apply() {
		animator?.stopAnimation(true)
		effect.effect = nil
		let animator = UIViewPropertyAnimator(duration: 1, curve: .linear) { [effect] in
			effect.effect = UIBlurEffect(style: .regular)
		}
		animator.pausesOnCompletion = true
		animator.fractionComplete = min(max(radius / 30, 0), 1)
		self.animator = animator
	}

	override func layoutSubviews() {
		super.layoutSubviews()
		for view in [effect, tint] {
			view.frame = bounds
			view.layer.cornerRadius = layer.cornerRadius
			view.layer.cornerCurve = layer.cornerCurve
			view.layer.maskedCorners = layer.maskedCorners
			view.clipsToBounds = true
		}
		// The children of the page come over both.
		sendSubviewToBack(tint)
		sendSubviewToBack(effect)
	}

	override func didMoveToWindow() {
		super.didMoveToWindow()
		// An animation that is not in a window loses its place.
		if window != nil { apply() }
	}
}
