import SwiftUI
import UIKit

/// More of SwiftUI: lists and forms, the controls that choose, and what is presented over the page.
/// An alert, a dialog, a sheet or a popover shows while `isPresented` is true, and says `dismiss`
/// when the user closes it.
struct MoreNodeView: View {
	@ObservedObject var node: SwiftNodeModel

	@ViewBuilder var body: some View {
		switch node.kind {
		case "Form": Form { children }
		case "List": list
		case "Section": section
		case "ScrollView":
			ScrollView(
				node.string("axes") == "horizontal" ? .horizontal : .vertical,
				showsIndicators: node.props["showsIndicators"] as? Bool ?? true
			) { children }
		case "LazyVStack":
			LazyVStack(alignment: horizontal(node.string("alignment")), spacing: node.number("spacing")) { children }
		case "LazyHStack":
			LazyHStack(alignment: vertical(node.string("alignment")), spacing: node.number("spacing")) { children }
		case "ControlGroup": ControlGroup { children }
		case "DisclosureGroup": disclosure
		case "Link": link
		case "Picker": picker
		case "DatePicker": datePicker
		case "ColorPicker": colorPicker
		case "SecureField": secureField
		case "Stepper": stepper
		case "Gauge": gauge
		case "Alert": alert
		case "ConfirmationDialog": confirmation
		case "BottomSheet": sheet
		case "Popover": popover
		case "ContextMenu": contextMenu
		case "SwipeActions": swipeActions
		default: EmptyView()
		}
	}

	private var children: NodeChildren { NodeChildren(nodes: node.content) }

	/// Sets a prop at once, as the user sees it, and tells Svelte, which sets the same a moment later.
	private func change(_ key: String, to value: Any) {
		node.props[key] = value
		node.send("change", ["value": value])
	}

	// MARK: Lists

	@ViewBuilder private var list: some View {
		let base = List { children }
		switch node.string("listStyle") {
		case "plain": base.listStyle(.plain)
		case "inset": base.listStyle(.inset)
		case "grouped": base.listStyle(.grouped)
		case "insetGrouped": base.listStyle(.insetGrouped)
		case "sidebar": base.listStyle(.sidebar)
		default: base
		}
	}

	private var section: some View {
		Section {
			children
		} header: {
			if let title = node.string("title") { Text(title) }
		} footer: {
			if let footer = node.string("footer") { Text(footer) }
		}
	}

	private var disclosure: some View {
		let isExpanded = Binding(
			get: { node.flag("isExpanded") },
			set: { value in
				change("isExpanded", to: value)
				node.touch()
			}
		)
		return DisclosureGroup(node.string("label") ?? "", isExpanded: isExpanded) { children }
	}

	@ViewBuilder private var link: some View {
		if let url = node.string("destination").flatMap(URL.init(string:)) {
			Link(destination: url) {
				if node.content.isEmpty { Text(node.string("label") ?? node.text) } else { children }
			}
		}
	}

	// MARK: Choosing

	private var picker: some View {
		let options = node.props["options"] as? [[String: Any]] ?? []
		let selection = Binding(
			get: { node.string("selection") ?? "" },
			set: { value in change("selection", to: value) }
		)
		let base = Picker(node.string("label") ?? "", selection: selection) {
			ForEach(Array(options.enumerated()), id: \.offset) { _, option in
				let value = option["value"] as? String ?? ""
				let title = option["label"] as? String ?? value
				if let symbol = option["systemImage"] as? String {
					Label(title, systemImage: symbol).tag(value)
				} else {
					Text(title).tag(value)
				}
			}
		}
		return Group {
			switch node.string("pickerStyle") {
			case "segmented": base.pickerStyle(.segmented)
			case "wheel": base.pickerStyle(.wheel)
			case "inline": base.pickerStyle(.inline)
			case "menu": base.pickerStyle(.menu)
			default: base
			}
		}
	}

	private var datePicker: some View {
		// Milliseconds since 1970, as a `Date` in JavaScript counts.
		let date = Binding(
			get: { node.number("value").map { Date(timeIntervalSince1970: Double($0) / 1000) } ?? Date() },
			set: { value in change("value", to: (value.timeIntervalSince1970 * 1000).rounded()) }
		)
		let components: DatePickerComponents = switch node.string("displayedComponents") {
		case "date": .date
		case "hourAndMinute": .hourAndMinute
		default: [.date, .hourAndMinute]
		}
		let base = DatePicker(node.string("label") ?? "", selection: date, displayedComponents: components)
		return Group {
			switch node.string("datePickerStyle") {
			case "graphical": base.datePickerStyle(.graphical)
			case "wheel": base.datePickerStyle(.wheel)
			case "compact": base.datePickerStyle(.compact)
			default: base
			}
		}
	}

	private var colorPicker: some View {
		let color = Binding(
			get: { swiftColor(node.props["selection"]) ?? .blue },
			set: { value in change("selection", to: hex(of: value)) }
		)
		return ColorPicker(
			node.string("label") ?? "",
			selection: color,
			supportsOpacity: node.props["supportsOpacity"] as? Bool ?? true
		)
	}

	private var secureField: some View {
		let text = Binding(
			get: { node.string("text") ?? "" },
			set: { value in
				guard value != node.string("text") ?? "" else { return }
				node.typed.append(value)
				change("text", to: value)
			}
		)
		return SecureField(node.string("placeholder") ?? "", text: text)
			.onSubmit { node.send("commit", [:]) }
	}

	private var stepper: some View {
		let step = Double(node.number("step") ?? 1)
		func move(by amount: Double) {
			var next = Double(node.number("value") ?? 0) + amount
			if let low = node.number("min") { next = max(Double(low), next) }
			if let high = node.number("max") { next = min(Double(high), next) }
			change("value", to: next)
		}
		return Stepper(node.string("label") ?? "", onIncrement: { move(by: step) }, onDecrement: { move(by: -step) })
	}

	@ViewBuilder private var gauge: some View {
		let low = Double(node.number("min") ?? 0)
		let high = max(low + .leastNonzeroMagnitude, Double(node.number("max") ?? 1))
		let value = min(high, max(low, Double(node.number("value") ?? low)))
		if #available(iOS 16.0, *) {
			let base = Gauge(value: value, in: low...high) {
				Text(node.string("label") ?? "")
			} currentValueLabel: {
				Text(node.string("currentValueLabel") ?? "")
			}
			switch node.string("gaugeStyle") {
			case "circular": base.gaugeStyle(.accessoryCircular)
			case "circularCapacity": base.gaugeStyle(.accessoryCircularCapacity)
			case "linear": base.gaugeStyle(.accessoryLinear)
			case "linearCapacity": base.gaugeStyle(.linearCapacity)
			default: base
			}
		} else {
			ProgressView(node.string("label") ?? "", value: value - low, total: high - low)
		}
	}

	// MARK: Over the page

	private var isPresented: Binding<Bool> {
		Binding(
			get: { node.flag("isPresented") },
			set: { shown in
				guard !shown, node.flag("isPresented") else { return }
				node.props["isPresented"] = false
				node.send("dismiss", [:])
			}
		)
	}

	/// What it is attached to: its children, or else nothing that takes room.
	@ViewBuilder private var anchor: some View {
		if node.content.isEmpty { Color.clear.frame(width: 0, height: 0) } else { ZStack { children } }
	}

	/// Its `actions`, which are data: a function cannot cross to here, so each answers with its place.
	private var actions: some View {
		let items = node.props["actions"] as? [[String: Any]] ?? []
		return ForEach(Array(items.enumerated()), id: \.offset) { index, item in
			Button(item["label"] as? String ?? "", role: role(item["role"] as? String)) {
				node.send("select", ["id": index])
			}
		}
	}

	private func role(_ name: String?) -> ButtonRole? {
		switch name {
		case "destructive": return .destructive
		case "cancel": return .cancel
		default: return nil
		}
	}

	private var alert: some View {
		anchor.alert(node.string("title") ?? "", isPresented: isPresented) {
			actions
		} message: {
			if let message = node.string("message") { Text(message) }
		}
	}

	private var confirmation: some View {
		let title = node.string("title") ?? ""
		return anchor.confirmationDialog(
			title,
			isPresented: isPresented,
			titleVisibility: title.isEmpty ? .hidden : .visible
		) {
			actions
		} message: {
			if let message = node.string("message") { Text(message) }
		}
	}

	private var sheet: some View {
		Color.clear.frame(width: 0, height: 0).sheet(isPresented: isPresented) { SheetBody(node: node) }
	}

	private var popover: some View {
		anchor.popover(isPresented: isPresented) {
			if let body = node.slot("content") {
				if #available(iOS 16.4, *) {
					NodeView(node: body).presentationCompactAdaptation(.popover)
				} else {
					NodeView(node: body)
				}
			}
		}
	}

	private var contextMenu: some View {
		anchor.contextMenu {
			if let menu = node.slot("menu") { NodeView(node: menu) }
		}
	}

	private var swipeActions: some View {
		Group { children }
			.swipeActions(
				edge: node.string("edge") == "leading" ? .leading : .trailing,
				allowsFullSwipe: node.props["allowsFullSwipe"] as? Bool ?? true
			) {
				if let actions = node.slot("actions") { NodeView(node: actions) }
			}
	}
}

/// What a sheet shows. A sheet has no anchor, so everything inside the node is its content.
private struct SheetBody: View {
	@ObservedObject var node: SwiftNodeModel

	var body: some View {
		let content = VStack(spacing: 0) { NodeChildren(nodes: node.children) }
			.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
		if #available(iOS 16.0, *) {
			content
				.presentationDetents(detents)
				.presentationDragIndicator(node.flag("showDragIndicator") ? .visible : .automatic)
		} else {
			content
		}
	}

	@available(iOS 16.0, *)
	private var detents: Set<PresentationDetent> {
		let made = (node.props["detents"] as? [Any] ?? []).compactMap { item -> PresentationDetent? in
			if let name = item as? String { return name == "medium" ? .medium : name == "large" ? .large : nil }
			guard let number = item as? NSNumber else { return nil }
			let value = CGFloat(truncating: number)
			// Up to 1 is a part of the screen. More is a height in points.
			return value <= 1 ? .fraction(value) : .height(value)
		}
		return made.isEmpty ? [.large] : Set(made)
	}
}

/// A color as `#rrggbbaa`.
private func hex(of color: Color) -> String {
	var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
	UIColor(color).getRed(&red, green: &green, blue: &blue, alpha: &alpha)
	func part(_ value: CGFloat) -> Int { Int((min(1, max(0, value)) * 255).rounded()) }
	return String(format: "#%02x%02x%02x%02x", part(red), part(green), part(blue), part(alpha))
}
