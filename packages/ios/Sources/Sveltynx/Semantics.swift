import Lynx
import UIKit

/// A view that tells a screen reader what `role` and `aria-*` say of it.
protocol SemanticView: UIView {
	var semantics: Semantics { get }
	/// Its `aria-label`, or the text of a `<text>`.
	var ownLabel: String? { get }
}

/**
 What `role` and `aria-*` say of an element, in iOS's words. VoiceOver then says what a thing is, and
 how it is, in the user's language. The texts are only put together when it asks.
 */
final class Semantics {
	weak var view: SemanticView?
	weak var ui: LynxUI<UIView>?

	var role: String? {
		didSet { if isControl, let view { Pointer.follow(view) } }
	}
	var roleDescription: String?
	var valueText: String?
	var isChecked = false
	var isSelected = false
	var isHidden = false
	var isAriaDisabled = false
	var isDisabledAttribute = false
	private var isDisabled: Bool { isAriaDisabled || isDisabledAttribute }
	private var wasAnnounced = false
	/// iOS has one stop either for a view or for what is inside. With both, this one is the view's.
	private lazy var standIn = view.map(StandIn.init)

	// MARK: Where VoiceOver stops

	var isControl: Bool { role.map(Self.controls.contains) ?? false }
	var isDialog: Bool { role.map(Self.dialogs.contains) ?? false }
	/// Such a thing is one stop, with all the text inside.
	private var isWhole: Bool { isControl || role.map(Self.whole.contains) ?? false }

	private var isInsideWhole: Bool {
		var around = view?.superview
		while let now = around {
			if let semantic = now as? SemanticView, semantic.semantics.isWhole { return true }
			around = now.superview
		}
		return false
	}

	private var isStop: Bool {
		guard let view, !isHidden, !view.bounds.isEmpty else { return false }
		if isControl { return true }
		guard !isInsideWhole else { return false }
		if view is SemanticText { return view.ownLabel != nil }
		if isWhole { return true }
		// The name of a dialog or a list is not a stop: what is inside is.
		return role == nil && view.ownLabel != nil
	}

	var isElement: Bool { isStop && elements == nil }

	/// The view and what can be reached inside, such as a delete button in a row that is a link.
	var elements: [Any]? {
		guard let view, isStop, let standIn else { return nil }
		let inside = isWhole ? view.controlsInside : view.firstStop(below: true) == nil ? [] : view.reachable
		return inside.isEmpty ? nil : [standIn] + inside
	}

	/// iOS would go by where things are, so a button that is a bit higher than the title next to it
	/// would come first. This is the order of the page.
	var inOrder: [Any]? {
		guard let view, !isStop else { return nil }
		// With these iOS does not look itself for what is hidden, and what is in front.
		let shown = view.reachable
		if let modal = shown.last(where: \.accessibilityViewIsModal) { return [modal] }
		return view.subviews.count > 1 ? shown : nil
	}

	/// A finger that explores the screen finds the button, and not the row around it.
	@available(iOS 18.0, *)
	func element(at point: CGPoint, with event: UIEvent?) -> Any? {
		guard let view, view.bounds.contains(point), elements != nil else { return nil }
		for inner in (isWhole ? view.controlsInside : view.reachable).reversed() {
			let found = inner.accessibilityHitTest(inner.convert(point, from: view), event: event)
			if let found = found as? NSObject, found.isAccessibilityElement { return found }
		}
		return standIn
	}

	// MARK: What it says

	var label: String? {
		let text = view?.ownLabel ?? (isWhole ? view?.textInside : nil)
		guard let roleDescription else { return text }
		// iOS has no place for it, so it comes where the name of the role would.
		return [text, roleDescription].compactMap { $0 }.joined(separator: ", ")
	}

	var value: String? {
		if let valueText { return valueText }
		guard let role, Self.toggles.contains(role) else { return nil }
		return isChecked ? "1" : "0"
	}

	/// The traits on top of the ones Lynx gave it.
	var traits: UIAccessibilityTraits {
		var traits: UIAccessibilityTraits = []
		if let role, roleDescription == nil {
			traits.formUnion(Self.traits[role] ?? [])
			// A switch of the phone itself knows what makes VoiceOver say "on" and "off".
			if Self.toggles.contains(role) { traits.formUnion(Self.realSwitch.accessibilityTraits) }
		}
		if isSelected || isChecked && role.map(Self.radios.contains) ?? false { traits.insert(.selected) }
		if isDisabled { traits.insert(.notEnabled) }
		return traits
	}

	/// VoiceOver says the name of a group when it goes in.
	var containerType: UIAccessibilityContainerType {
		guard let role, !isWhole else { return .none }
		if role == "list" { return .list }
		return view?.ownLabel == nil ? .none : .semanticGroup
	}

	// MARK: What it does

	private var canTap: Bool { ui?.eventSet()?[LynxEventTap] != nil }
	var respondsToUser: Bool { canTap && !isDisabled }

	/// A double tap. Gives false to let the system touch the middle of it.
	func activate() -> Bool {
		if isDisabled { return true }
		guard canTap, let ui, let view, let root = ui.context?.rootView else { return false }
		let middle = CGPoint(x: view.bounds.midX, y: view.bounds.midY)
		let onPage = view.convert(middle, to: root)
		let event = LynxTouchEvent(name: LynxEventTap, targetTag: ui.sign, clientPoint: onPage, pagePoint: onPage, viewPoint: middle)
		event.eventTarget = ui
		event.timestamp = Date().timeIntervalSince1970
		ui.context?.eventEmitter?.dispatchTouchEvent(event)
		return true
	}

	/// A dialog keeps VoiceOver inside, and a message that shows by itself is read.
	func windowChanged() {
		guard let view else { return }
		if isDialog {
			if view.window != nil { ScreenReader.enter(view) } else { ScreenReader.leave(view) }
		}
		// Going back to a page puts its views in the window again, which is no news.
		if let role, Self.announced.contains(role), view.window != nil, !wasAnnounced {
			wasAnnounced = true
			ScreenReader.announce(view, interrupts: role == "alert")
		}
	}

	private static let toggles: Set = ["switch", "checkbox", "menuitemcheckbox"]
	private static let radios: Set = ["radio", "menuitemradio"]
	private static let controls = toggles.union(radios).union(["button", "link", "tab", "option", "menuitem", "combobox", "slider"])
	private static let whole: Set = ["heading", "img", "image", "progressbar"]
	private static let dialogs: Set = ["dialog", "alertdialog"]
	private static let announced: Set = ["alert", "status"]
	private static let traits: [String: UIAccessibilityTraits] = [
		"button": .button,
		"link": .link,
		"tab": .button,
		"tablist": .tabBar,
		"option": .button,
		"menuitem": .button,
		"combobox": .button,
		"radio": .button,
		"menuitemradio": .button,
		"heading": .header,
		"img": .image,
		"image": .image,
		"progressbar": .updatesFrequently,
	]
	private static let realSwitch = UISwitch()
}

/// Says the same as the view it stands for.
private final class StandIn: UIAccessibilityElement {
	private weak var view: SemanticView?

	init(_ view: SemanticView) {
		self.view = view
		super.init(accessibilityContainer: view)
	}

	override var accessibilityLabel: String? { get { view?.accessibilityLabel } set {} }
	override var accessibilityValue: String? { get { view?.accessibilityValue } set {} }
	override var accessibilityTraits: UIAccessibilityTraits { get { view?.accessibilityTraits ?? [] } set {} }
	override var accessibilityFrame: CGRect {
		get { view.map { UIAccessibility.convertToScreenCoordinates($0.bounds, in: $0) } ?? .zero }
		set {}
	}
	override var accessibilityRespondsToUserInteraction: Bool {
		get { view?.accessibilityRespondsToUserInteraction ?? false }
		set {}
	}
	override func accessibilityActivate() -> Bool { view?.accessibilityActivate() ?? false }
}

extension UIView {
	private var isOutOfReach: Bool { isHidden || alpha < 0.01 || accessibilityElementsHidden }
	fileprivate var reachable: [UIView] { subviews.filter { !$0.isOutOfReach } }

	private var isControl: Bool {
		// A hidden field has no size.
		!bounds.isEmpty && (self is UITextInput || (self as? SemanticView)?.semantics.isControl == true)
	}

	fileprivate var controlsInside: [UIView] {
		reachable.flatMap { $0.isControl ? [$0] : $0.controlsInside }
	}

	var textInside: String? {
		let texts = textsInside
		return texts.isEmpty ? nil : texts.joined(separator: ", ")
	}

	private var textsInside: [String] {
		reachable.flatMap { view -> [String] in
			if view.isControl || view is UITextInput { return [] }
			if view is SemanticView || view.isAccessibilityElement, let label = view.accessibilityLabel?.spoken { return [label] }
			return view.textsInside
		}
	}

	/// The first thing VoiceOver can stop at.
	func firstStop(below: Bool = false) -> Any? {
		if !below {
			if isOutOfReach { return nil }
			if isAccessibilityElement { return self }
		}
		for inner in below ? subviews : accessibilityElements ?? subviews {
			guard let view = inner as? UIView else { return inner }
			if let stop = view.firstStop() { return stop }
		}
		return nil
	}
}

extension String {
	/// Without the space around it, and nothing if that is all there is.
	var spoken: String? {
		let text = trimmingCharacters(in: .whitespacesAndNewlines)
		return text.isEmpty ? nil : text
	}
}
