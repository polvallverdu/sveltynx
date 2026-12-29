import Lynx
import SwiftUI
import UIKit

/// One SwiftUI view, as Svelte describes it. A `<native-swift-node>` owns one and draws nothing
/// itself: the `<native-swift-host>` around it draws the whole tree in a single hosting controller,
/// so SwiftUI lays the views out and composites them together.
final class SwiftNodeModel: ObservableObject, Identifiable {
	@Published var kind = ""
	@Published var props: [String: Any] = [:]
	@Published var modifiers: [[String: Any]] = []
	@Published var text = ""
	@Published var children: [SwiftNodeModel] = [] {
		didSet { for child in children { child.parent = self } }
	}

	weak var parent: SwiftNodeModel?
	/// What the user typed that Svelte has not answered yet. Its answers are older than the field.
	var typed: [String] = []
	/// Sends an event to the element in Svelte's tree.
	var send: (String, [String: Any]) -> Void = { _, _ in }
	/// Set on the host's model: something in the tree changed, so its size may have too.
	var changed: (() -> Void)?

	func touch() {
		var node = self
		while let parent = node.parent { node = parent }
		node.changed?()
	}

	/// A child that fills a named place of this view, such as a menu's label.
	func slot(_ name: String) -> SwiftNodeModel? {
		children.first { $0.kind == "Slot" && $0.props["name"] as? String == name }
	}

	var content: [SwiftNodeModel] { children.filter { $0.kind != "Slot" } }

	func string(_ key: String) -> String? { props[key] as? String }
	func number(_ key: String) -> CGFloat? { (props[key] as? NSNumber).map { CGFloat(truncating: $0) } }
	func flag(_ key: String) -> Bool { props[key] as? Bool ?? false }
}

/// `<native-swift-node>`. Its view is never shown.
class SwiftNode: LynxUI<UIView> {
	let model = SwiftNodeModel()
	private var syncing = false

	override init(view: UIView?) {
		super.init(view: view)
		model.send = { [weak self] name, detail in
			guard let self else { return }
			context?.eventEmitter?.send(LynxDetailEvent(name: name, targetSign: sign, detail: detail))
		}
	}

	override func createView() -> UIView? {
		let view = UIView()
		view.isHidden = true
		return view
	}

	@objc(__lynx_props_group_config__swift_node)
	class func nodeConfig() -> [[String]] {
		[
			["kind", "setKind", "NSString*"],
			["props", "setProps", "NSDictionary*"],
			["modifiers", "setModifiers", "NSArray*"],
			["text", "setNodeText", "NSString*"],
		]
	}

	@objc(setKind:requestReset:)
	func setKind(_ kind: String?, requestReset: Bool) {
		model.kind = kind ?? ""
		model.touch()
	}

	@objc(setProps:requestReset:)
	func setProps(_ props: NSDictionary?, requestReset: Bool) {
		var next = requestReset ? [:] : props as? [String: Any] ?? [:]
		if let text = next["text"] as? String, let index = model.typed.firstIndex(of: text) {
			model.typed.removeFirst(index + 1)
			if !model.typed.isEmpty { next["text"] = model.props["text"] }
		} else {
			model.typed = []
		}
		model.props = next
		propsChanged()
		model.touch()
	}

	@objc(setModifiers:requestReset:)
	func setModifiers(_ modifiers: NSArray?, requestReset: Bool) {
		model.modifiers = requestReset ? [] : modifiers as? [[String: Any]] ?? []
		model.touch()
	}

	@objc(setNodeText:requestReset:)
	func setNodeText(_ text: String?, requestReset: Bool) {
		model.text = text ?? ""
		model.touch()
	}

	func propsChanged() {}

	override func insertChild(_ child: LynxUI<UIView>, at index: Int) {
		// Not into the view: SwiftUI draws the children.
		didInsertChild(child, at: index)
		sync()
	}

	override func willRemove(_ subComponent: LynxUI<UIView>) {
		// It is still among the children here.
		guard !syncing else { return }
		syncing = true
		DispatchQueue.main.async { [self] in
			syncing = false
			sync()
		}
	}

	private func sync() {
		let wanted = children.compactMap { ($0 as? SwiftNode)?.model }
		guard wanted.count != model.children.count || !zip(wanted, model.children).allSatisfy({ $0 === $1 })
		else { return }
		model.children = wanted
		model.touch()
	}
}

/// `<native-swift-host>`: where a SwiftUI tree starts.
final class SwiftHost: SwiftNode {
	private var reported = CGSize(width: -1, height: -1)

	override func createView() -> UIView? {
		let view = SwiftHostView(model: model)
		view.measured = { [weak self] size in self?.report(size) }
		model.changed = { [weak view] in view?.setNeedsMeasure() }
		return view
	}

	override func propsChanged() {
		guard let view = view() as? SwiftHostView else { return }
		switch model.string("colorScheme") {
		case "dark": view.overrideUserInterfaceStyle = .dark
		case "light": view.overrideUserInterfaceStyle = .light
		default: view.overrideUserInterfaceStyle = .unspecified
		}
	}

	/// Gives Lynx the size SwiftUI wants, which it uses wherever the style leaves one open.
	private func report(_ size: CGSize) {
		guard abs(size.width - reported.width) > 0.25 || abs(size.height - reported.height) > 0.25 else { return }
		reported = size
		context?.findShadowNodeAndRunTask(sign) { node in
			guard let node = node as? SwiftHostShadow else { return }
			node.ideal = size
			node.setNeedsLayout()
		}
	}
}

/// Lays the host out at the size SwiftUI asked for, as a `<text>` is at the size of its words.
final class SwiftHostShadow: LynxShadowNode, LynxMeasureDelegate {
	var ideal = CGSize.zero

	override init(sign: Int, tagName: String) {
		super.init(sign: sign, tagName: tagName)
		measureDelegate = self
	}

	func measure(
		_ node: LynxLayoutNode<AnyObject>, withWidth width: CGFloat, widthMode: LynxMeasureMode,
		height: CGFloat, heightMode: LynxMeasureMode
	) -> CGSize {
		func fit(_ wanted: CGFloat, _ given: CGFloat, _ mode: LynxMeasureMode) -> CGFloat {
			switch mode {
			case .definite: return given
			case .atMost: return min(wanted, given)
			default: return wanted
			}
		}
		return CGSize(width: fit(ideal.width, width, widthMode), height: fit(ideal.height, height, heightMode))
	}
}

final class SwiftHostView: UIView {
	private let host: UIHostingController<HostRoot>
	private var measuring = false
	private var measuredWidth: CGFloat = -1
	private var moves: [NSKeyValueObservation] = []
	private var moving = false
	var measured: ((CGSize) -> Void)?

	init(model: SwiftNodeModel) {
		host = UIHostingController(rootView: HostRoot(model: model))
		super.init(frame: .zero)
		// A host is a piece of a page, not a screen: the page already keeps clear of the notch.
		if #available(iOS 16.4, *) { host.safeAreaRegions = [] }
		host.view.backgroundColor = .clear
		host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		host.view.frame = bounds
		// Glass and shadows draw outside the frame of what casts them.
		clipsToBounds = false
		host.view.clipsToBounds = false
		addSubview(host.view)
	}

	required init?(coder: NSCoder) { nil }

	override func didMoveToWindow() {
		super.didMoveToWindow()
		// Menus and sheets are presented from the controller, which needs a parent for that.
		let parent = window == nil ? nil : nearestController
		if host.parent !== parent {
			host.willMove(toParent: nil)
			host.removeFromParent()
			if let parent {
				parent.addChild(host)
				host.didMove(toParent: parent)
			}
		}
		setNeedsMeasure()
		followMoves()
	}

	/// Lynx moves views by the transform of their layer, for `transform` and for animations. UIKit does
	/// not see that, so SwiftUI is not told and keeps the place it had before for a screen reader.
	private func followMoves() {
		moves = []
		guard window != nil else { return }
		for view in sequence(first: self as UIView, next: \.superview) {
			moves.append(view.layer.observe(\.transform) { [weak self] _, _ in self?.moved() })
		}
	}

	/// Moves SwiftUI's view and puts it back in one go, so it never shows. A new layout is not enough for
	/// SwiftUI to look where it is. Waits for the rest of the update, as many views can move in one.
	private func moved() {
		guard !moving else { return }
		moving = true
		DispatchQueue.main.async { [self] in
			moving = false
			host.view.frame = bounds.offsetBy(dx: 0, dy: 1)
			host.view.frame = bounds
		}
	}

	override func layoutSubviews() {
		super.layoutSubviews()
		clipsToBounds = false
		if abs(bounds.width - measuredWidth) > 0.25 { setNeedsMeasure() }
	}

	override func traitCollectionDidChange(_ previous: UITraitCollection?) {
		super.traitCollectionDidChange(previous)
		setNeedsMeasure()
	}

	/// Waits for the rest of the update: Svelte sets several views in one turn.
	func setNeedsMeasure() {
		guard !measuring else { return }
		measuring = true
		DispatchQueue.main.async { [self] in
			measuring = false
			measure()
		}
	}

	private func measure() {
		let ideal = host.view.intrinsicContentSize
		var size = CGSize(width: max(0, ideal.width), height: max(0, ideal.height))
		measuredWidth = bounds.width
		// Lynx chose another width, as for a host that fills its row. Text may wrap to more lines in it.
		if bounds.width > 0, abs(bounds.width - size.width) > 0.25 {
			let fitted = host.sizeThatFits(in: CGSize(width: bounds.width, height: .greatestFiniteMagnitude))
			if fitted.height.isFinite, fitted.height < 100_000 { size.height = fitted.height }
		}
		measured?(CGSize(width: ceil(size.width), height: ceil(size.height)))
	}
}

struct HostRoot: View {
	@ObservedObject var model: SwiftNodeModel
	@Namespace private var namespace

	var body: some View {
		ZStack { NodeChildren(nodes: model.content) }
			.modifier(NodeModifiers(node: model))
			.environment(\.hostNamespace, namespace)
	}
}

private struct HostNamespaceKey: EnvironmentKey {
	static let defaultValue: Namespace.ID? = nil
}

extension EnvironmentValues {
	var hostNamespace: Namespace.ID? {
		get { self[HostNamespaceKey.self] }
		set { self[HostNamespaceKey.self] = newValue }
	}
}

struct NodeChildren: View {
	let nodes: [SwiftNodeModel]

	var body: some View {
		ForEach(nodes) { NodeView(node: $0) }
	}
}

struct NodeView: View {
	@ObservedObject var node: SwiftNodeModel

	var body: some View {
		content.modifier(NodeModifiers(node: node))
	}

	@ViewBuilder private var content: some View {
		switch node.kind {
		case "HStack", "VStack", "ZStack", "Group", "GlassEffectContainer", "Slot": container
		case "Spacer": Spacer(minLength: node.number("minLength"))
		case "Divider": Divider()
		case "Text": Text(words)
		case "Image": Image(systemName: node.string("systemName") ?? "")
		case "Label": label
		case "Button": button
		case "Toggle": toggle
		case "ProgressView": progress
		case "Slider": slider
		case "TextField": field
		case "Menu": menu
		default: MoreNodeView(node: node)
		}
	}

	private var words: String { node.string("text") ?? node.text }
	private var children: NodeChildren { NodeChildren(nodes: node.content) }

	@ViewBuilder private var container: some View {
		switch node.kind {
		case "HStack":
			HStack(alignment: vertical(node.string("alignment")), spacing: node.number("spacing")) { children }
		case "VStack":
			VStack(alignment: horizontal(node.string("alignment")), spacing: node.number("spacing")) { children }
		case "ZStack":
			ZStack(alignment: alignment(node.string("alignment")) ?? .center) { children }
		case "GlassEffectContainer":
			glassContainer
		default:
			Group { children }
		}
	}

	@ViewBuilder private var glassContainer: some View {
		#if compiler(>=6.2)
		if #available(iOS 26.0, *) {
			GlassEffectContainer(spacing: node.number("spacing")) { children }
		} else {
			Group { children }
		}
		#else
		Group { children }
		#endif
	}

	/// What a control shows: its children, or else its `label` and `systemImage`.
	@ViewBuilder private var label: some View {
		let title = node.string("title") ?? node.string("label") ?? node.text
		if !node.content.isEmpty {
			children
		} else if let symbol = node.string("systemImage") {
			if title.isEmpty { Image(systemName: symbol) } else { Label(title, systemImage: symbol) }
		} else {
			Text(title)
		}
	}

	private var role: ButtonRole? {
		switch node.string("role") {
		case "destructive": return .destructive
		case "cancel": return .cancel
		default: return nil
		}
	}

	private var button: some View {
		Button(role: role, action: { node.send("press", [:]) }) { label }
	}

	private var toggle: some View {
		let isOn = Binding(
			get: { node.flag("isOn") },
			set: { value in
				// Shown at once. Svelte sets the same value a moment later.
				node.props["isOn"] = value
				node.send("change", ["value": value])
			}
		)
		return Toggle(isOn: isOn) { label }
	}

	@ViewBuilder private var progress: some View {
		let title = node.string("label") ?? ""
		if let value = node.number("value") {
			let part = Double(min(1, max(0, value.isFinite ? value : 0)))
			if title.isEmpty { ProgressView(value: part) } else { ProgressView(title, value: part) }
		} else if title.isEmpty {
			ProgressView()
		} else {
			ProgressView(title)
		}
	}

	private var slider: some View {
		let low = Double(node.number("min") ?? 0)
		let high = max(low + .leastNonzeroMagnitude, Double(node.number("max") ?? 1))
		let value = Binding(
			get: { min(high, max(low, Double(node.number("value") ?? low))) },
			set: { value in
				node.props["value"] = value
				node.send("change", ["value": value])
			}
		)
		return Group {
			if let step = node.number("step"), step > 0 {
				SwiftUI.Slider(value: value, in: low...high, step: Double(step))
			} else {
				SwiftUI.Slider(value: value, in: low...high)
			}
		}
	}

	private var field: some View {
		let text = Binding(
			get: { node.string("text") ?? "" },
			set: { value in
				guard value != node.string("text") ?? "" else { return }
				node.typed.append(value)
				node.props["text"] = value
				node.send("change", ["value": value])
			}
		)
		return TextField(node.string("placeholder") ?? "", text: text)
			.onSubmit { node.send("commit", [:]) }
	}

	private var menu: some View {
		Menu {
			children
		} label: {
			if let custom = node.slot("label") {
				NodeView(node: custom)
			} else if let symbol = node.string("systemImage") {
				Label(node.string("label") ?? "", systemImage: symbol)
			} else {
				Text(node.string("label") ?? "")
			}
		}
	}
}

func vertical(_ name: String?) -> VerticalAlignment {
	switch name {
	case "top": return .top
	case "bottom": return .bottom
	case "firstTextBaseline": return .firstTextBaseline
	case "lastTextBaseline": return .lastTextBaseline
	default: return .center
	}
}

func horizontal(_ name: String?) -> HorizontalAlignment {
	switch name {
	case "leading": return .leading
	case "trailing": return .trailing
	default: return .center
	}
}

func alignment(_ name: String?) -> Alignment? {
	switch name {
	case "center": return .center
	case "leading": return .leading
	case "trailing": return .trailing
	case "top": return .top
	case "bottom": return .bottom
	case "topLeading": return .topLeading
	case "topTrailing": return .topTrailing
	case "bottomLeading": return .bottomLeading
	case "bottomTrailing": return .bottomTrailing
	default: return nil
	}
}
