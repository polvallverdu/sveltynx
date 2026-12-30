import Lynx
import UIKit

/// The native control works in whole steps. Slider.svelte converts them to the app's values.
final class Slider: LynxUI<SliderView> {
	override func createView() -> SliderView? {
		let slider = SliderView()
		// iOS 26 tells of a move while it commits a frame, when the layers are already drawn. What the app
		// changes then would show in parts, so it hears of it right after, in time for the next frame.
		slider.onStep = { [weak self] event, step in
			DispatchQueue.main.async { self?.send(event, ["step": step]) }
		}
		return slider
	}

	@objc(__lynx_props_group_config__slider)
	class func sliderConfig() -> [[String]] {
		[
			["steps", "setSteps", "NSInteger"],
			["step", "setStep", "NSInteger"],
			["is-disabled", "setDisabled", "BOOL"],
			["aria-label", "setSliderLabel", "NSString*"],
			["value-text", "setValueText", "NSString*"],
			["color", "setSliderColor", "UIColor*"],
			["background-color", "setTrackColor", "UIColor*"],
		]
	}

	@objc(setSteps:requestReset:)
	func setSteps(_ steps: Int, requestReset: Bool) { view().steps = requestReset ? 100 : max(0, steps) }

	@objc(setStep:requestReset:)
	func setStep(_ step: Int, requestReset: Bool) {
		let slider = view()
		if !slider.isTracking { slider.requestedStep = requestReset ? 0 : step }
	}

	@objc(setDisabled:requestReset:)
	func setDisabled(_ disabled: Bool, requestReset: Bool) { view().isEnabled = requestReset || !disabled }

	@objc(setSliderLabel:requestReset:)
	func setSliderLabel(_ text: String?, requestReset: Bool) { view().accessibilityLabel = requestReset ? nil : text }

	@objc(setValueText:requestReset:)
	func setValueText(_ text: String?, requestReset: Bool) { view().valueText = requestReset ? nil : text }

	@objc(setSliderColor:requestReset:)
	func setSliderColor(_ color: UIColor?, requestReset: Bool) {
		let tint = requestReset ? nil : color
		view().minimumTrackTintColor = tint
		view().thumbTintColor = tint
	}

	@objc(setTrackColor:requestReset:)
	func setTrackColor(_ color: UIColor?, requestReset: Bool) {
		view().maximumTrackTintColor = requestReset ? nil : color
	}
}

final class SliderView: UISlider {
	var onStep: (String, Int) -> Void = { _, _ in }
	var steps = 100 { didSet { updateStep() } }
	var requestedStep = 0 { didSet { updateStep() } }
	var valueText: String?
	private var step = 0

	override init(frame: CGRect) {
		super.init(frame: frame)
		isAccessibilityElement = true
		addTarget(self, action: #selector(moved), for: .valueChanged)
		addTarget(self, action: #selector(settled), for: [.touchUpInside, .touchUpOutside, .touchCancel])
	}

	required init?(coder: NSCoder) { nil }

	private func updateStep() {
		step = min(max(0, requestedStep), steps)
		value = steps == 0 ? 0 : Float(Double(step) / Double(steps))
	}

	@objc private func moved() {
		let before = step
		let position = Double(value)
		if position <= 0 { requestedStep = 0 }
		else if position >= 1 { requestedStep = steps }
		else { requestedStep = Int((position * Double(steps)).rounded()) }
		if step != before {
			onStep("moved", step)
			if !isTracking { settled() }
		}
	}

	@objc private func settled() { onStep("settled", step) }

	override var accessibilityValue: String? {
		get { valueText ?? super.accessibilityValue }
		set { super.accessibilityValue = newValue }
	}

	/// Lynx sets the traits of its views, and so takes away what tells VoiceOver that a slider can be moved.
	override var accessibilityTraits: UIAccessibilityTraits {
		get { super.accessibilityTraits.union(isEnabled ? .adjustable : [.adjustable, .notEnabled]) }
		set { super.accessibilityTraits = newValue }
	}

	override func accessibilityIncrement() { adjust(by: 1) }
	override func accessibilityDecrement() { adjust(by: -1) }

	private func adjust(by amount: Int) {
		guard isEnabled, amount > 0 ? step < steps : step > 0 else { return }
		requestedStep = step + amount
		onStep("moved", step)
		settled()
	}
}
