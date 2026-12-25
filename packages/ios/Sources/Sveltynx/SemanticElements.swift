import Lynx
import UIKit

private protocol HasSemantics {
	var semantics: Semantics { get }
}

/// Lynx's `<view>`, which `<a>` and `<button>` are too.
final class ViewElement: LynxUIView, HasSemantics {
	fileprivate let semantics = Semantics()

	override func createView() -> UIView? {
		semantics.ui = self
		return SemanticBox(semantics)
	}

	override func willRemove(_ child: LynxUI<UIView>) {
		let screen = sequence(first: self as LynxUI<UIView>, next: \.parent).lazy.compactMap { $0 as? Screen }.first
		if screen?.keeps(child, in: view()) != true { super.willRemove(child) }
	}
}

/// Lynx's `<text>`, which can be a heading, or an error that is read when it shows.
final class TextElement: LynxUIText, HasSemantics {
	fileprivate let semantics = Semantics()

	override func createView() -> LynxTextView? {
		semantics.ui = unsafeBitCast(self, to: LynxUI<UIView>.self)
		let view = SemanticText()
		view.semantics = semantics
		semantics.view = view
		view.isOpaque = false
		view.contentMode = .scaleAspectFit
		view.ui = self
		return view
	}

	/// Lynx removes the picture of the text here, and draws the new one when the frame is committed. A
	/// native control may tell of a change during that commit, after it has drawn the layers, as a slider
	/// does on iOS 26. The text would be blank for that frame, so it keeps the old picture until then.
	override func updateFrame(
		_ frame: CGRect, withPadding padding: UIEdgeInsets, border: UIEdgeInsets, margin: UIEdgeInsets,
		withLayoutAnimation animated: Bool
	) {
		let layer = view().layer.sublayers?.first { $0 is LynxTextOverflowLayer }
		let picture = layer?.contents
		super.updateFrame(frame, withPadding: padding, border: border, margin: margin, withLayoutAnimation: animated)
		if let layer, let picture, layer.contents == nil {
			layer.contents = picture
			layer.setNeedsDisplay()
		}
	}
}

/// Lynx looks for attributes in the classes above too, so this is there once for both.
extension LynxUI {
	@objc(__lynx_props_group_config__semantics)
	class func semanticsConfig() -> [[String]] {
		[
			["role", "setSemanticRole", "NSString*"],
			["aria-roledescription", "setSemanticRoleDescription", "NSString*"],
			["aria-valuetext", "setSemanticValue", "NSString*"],
			["aria-checked", "setSemanticChecked", "NSString*"],
			["aria-selected", "setSemanticSelected", "NSString*"],
			["aria-hidden", "setSemanticHidden", "NSString*"],
			["aria-disabled", "setSemanticDisabled", "NSString*"],
			["disabled", "setDisabledAttribute", "NSString*"],
		]
	}

	@objc(setSemanticRole:requestReset:)
	func setSemanticRole(_ text: String?, reset: Bool) { semantics(of: self)?.role = reset ? nil : text }

	@objc(setSemanticRoleDescription:requestReset:)
	func setSemanticRoleDescription(_ text: String?, reset: Bool) { semantics(of: self)?.roleDescription = reset ? nil : text?.spoken }

	@objc(setSemanticValue:requestReset:)
	func setSemanticValue(_ text: String?, reset: Bool) { semantics(of: self)?.valueText = reset ? nil : text?.spoken }

	@objc(setSemanticChecked:requestReset:)
	func setSemanticChecked(_ text: String?, reset: Bool) { semantics(of: self)?.isChecked = text == "true" }

	@objc(setSemanticSelected:requestReset:)
	func setSemanticSelected(_ text: String?, reset: Bool) { semantics(of: self)?.isSelected = text == "true" }

	@objc(setSemanticHidden:requestReset:)
	func setSemanticHidden(_ text: String?, reset: Bool) { semantics(of: self)?.isHidden = text == "true" }

	@objc(setSemanticDisabled:requestReset:)
	func setSemanticDisabled(_ text: String?, reset: Bool) { semantics(of: self)?.isAriaDisabled = !reset && text != "false" }

	@objc(setDisabledAttribute:requestReset:)
	func setDisabledAttribute(_ text: String?, reset: Bool) { semantics(of: self)?.isDisabledAttribute = !reset && text != "false" }
}

/// Lynx keeps `user-interaction-enabled` for its own events. UIKit's touches must pass as well, or a
/// map under the element cannot be moved.
private func letsTouchesThrough(_ semantics: Semantics, _ point: CGPoint) -> Bool {
	semantics.ui.map { !$0.shouldHitTest(point, with: nil) } ?? false
}

private func semantics(of element: AnyObject) -> Semantics? { (element as? HasSemantics)?.semantics }

/// The view of a `<view>`. Lynx's own is not public, so what it does with touches is here again.
final class SemanticBox: UIView, SemanticView {
	let semantics: Semantics

	init(_ semantics: Semantics) {
		self.semantics = semantics
		super.init(frame: .zero)
		semantics.view = self
	}

	required init?(coder: NSCoder) { nil }

	/// What sticks out of a view can be touched too, if it is seen.
	override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
		guard isUserInteractionEnabled, !isHidden, alpha > 0.01, !letsTouchesThrough(semantics, point) else { return nil }
		if !clipsToBounds, layer.mask == nil {
			for view in subviews.reversed() {
				if let found = view.hitTest(convert(point, to: view), with: event) { return found }
			}
		}
		return super.hitTest(point, with: event)
	}

	override func didMoveToWindow() {
		super.didMoveToWindow()
		semantics.windowChanged()
	}

	var ownLabel: String? { super.accessibilityLabel?.spoken }

	// Lynx sets some of these as well. What it says of the element itself is not for it to decide.
	override var isAccessibilityElement: Bool { get { semantics.isElement } set {} }
	override var accessibilityElements: [Any]? {
		get { semantics.elements ?? super.accessibilityElements ?? semantics.inOrder }
		set { super.accessibilityElements = newValue }
	}
	override var accessibilityElementsHidden: Bool {
		get { semantics.isHidden || super.accessibilityElementsHidden }
		set { super.accessibilityElementsHidden = newValue }
	}
	override var accessibilityLabel: String? {
		get { semantics.label }
		set { super.accessibilityLabel = newValue }
	}
	override var accessibilityValue: String? {
		get { semantics.value ?? super.accessibilityValue }
		set { super.accessibilityValue = newValue }
	}
	override var accessibilityTraits: UIAccessibilityTraits {
		get { super.accessibilityTraits.union(semantics.traits) }
		set { super.accessibilityTraits = newValue }
	}
	override var accessibilityContainerType: UIAccessibilityContainerType { get { semantics.containerType } set {} }
	override var accessibilityRespondsToUserInteraction: Bool { get { semantics.respondsToUser } set {} }
	override func accessibilityActivate() -> Bool { semantics.activate() }
	override func accessibilityPerformEscape() -> Bool { semantics.isDialog && BackHandler.back() }
	@available(iOS 18.0, *)
	override func accessibilityHitTest(_ point: CGPoint, event: UIEvent?) -> Any? {
		semantics.element(at: point, with: event) ?? super.accessibilityHitTest(point, event: event)
	}
}

/// The view of a `<text>`.
final class SemanticText: LynxTextView, SemanticView {
	fileprivate(set) var semantics = Semantics()

	override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
		letsTouchesThrough(semantics, point) ? nil : super.hitTest(point, with: event)
	}

	override func didMoveToWindow() {
		super.didMoveToWindow()
		semantics.windowChanged()
	}

	/// Lynx forgets the text when an `aria-label` goes away.
	var ownLabel: String? { super.accessibilityLabel?.spoken ?? ui?.renderer?.attrStr.string.spoken }

	override var isAccessibilityElement: Bool { get { semantics.isElement } set {} }
	override var accessibilityElementsHidden: Bool {
		get { semantics.isHidden || super.accessibilityElementsHidden }
		set { super.accessibilityElementsHidden = newValue }
	}
	override var accessibilityLabel: String? {
		get { semantics.label }
		set { super.accessibilityLabel = newValue }
	}
	override var accessibilityValue: String? {
		get { semantics.value ?? super.accessibilityValue }
		set { super.accessibilityValue = newValue }
	}
	override var accessibilityTraits: UIAccessibilityTraits {
		get { super.accessibilityTraits.union(semantics.traits) }
		set { super.accessibilityTraits = newValue }
	}
	override var accessibilityRespondsToUserInteraction: Bool { get { semantics.respondsToUser } set {} }
	override func accessibilityActivate() -> Bool { semantics.activate() }
}
