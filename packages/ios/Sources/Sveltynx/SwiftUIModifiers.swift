import SwiftUI
import UIKit

/// Applies a view's `modifiers` in the order Svelte gave them, as SwiftUI code would.
struct NodeModifiers: ViewModifier {
	@ObservedObject var node: SwiftNodeModel
	@Environment(\.hostNamespace) private var namespace

	func body(content: Content) -> some View {
		node.modifiers.reduce(AnyView(content)) { view, item in
			apply(item, to: view)
		}
	}

	private func apply(_ item: [String: Any], to view: AnyView) -> AnyView {
		func number(_ key: String) -> CGFloat? {
			if item[key] as? String == "infinity" { return .infinity }
			return (item[key] as? NSNumber).map { CGFloat(truncating: $0) }
		}
		func string(_ key: String) -> String? { item[key] as? String }
		func flag(_ key: String, _ fallback: Bool = true) -> Bool { item[key] as? Bool ?? fallback }

		switch string("type") {
		case "padding":
			let all = number("all")
			let horizontal = number("horizontal") ?? all
			let vertical = number("vertical") ?? all
			let top = number("top") ?? vertical
			let leading = number("leading") ?? horizontal
			let bottom = number("bottom") ?? vertical
			let trailing = number("trailing") ?? horizontal
			if top == nil, leading == nil, bottom == nil, trailing == nil { return AnyView(view.padding()) }
			return AnyView(view.padding(EdgeInsets(top: top ?? 0, leading: leading ?? 0, bottom: bottom ?? 0, trailing: trailing ?? 0)))
		case "frame":
			let place = alignment(string("alignment")) ?? .center
			if number("width") != nil || number("height") != nil {
				return AnyView(view.frame(width: number("width"), height: number("height"), alignment: place))
			}
			return AnyView(view.frame(
				minWidth: number("minWidth"), idealWidth: number("idealWidth"), maxWidth: number("maxWidth"),
				minHeight: number("minHeight"), idealHeight: number("idealHeight"), maxHeight: number("maxHeight"),
				alignment: place
			))
		case "fixedSize":
			return AnyView(view.fixedSize(horizontal: flag("horizontal"), vertical: flag("vertical")))
		case "offset":
			return AnyView(view.offset(x: number("x") ?? 0, y: number("y") ?? 0))
		case "layoutPriority":
			return AnyView(view.layoutPriority(Double(number("value") ?? 0)))
		case "zIndex":
			return AnyView(view.zIndex(Double(number("value") ?? 0)))
		case "opacity":
			return AnyView(view.opacity(Double(number("value") ?? 1)))
		case "background":
			let fill: AnyShapeStyle = material(string("material")).map(AnyShapeStyle.init)
				?? AnyShapeStyle(swiftColor(item["color"]) ?? .clear)
			if let shape = ErasedShape(item["shape"]) { return AnyView(view.background(fill, in: shape)) }
			return AnyView(view.background(fill))
		case "foregroundStyle":
			return AnyView(view.foregroundStyle(swiftColor(item["color"]) ?? .primary))
		case "tint":
			return AnyView(view.tint(swiftColor(item["color"])))
		case "font":
			return AnyView(view.font(font(item)))
		case "bold":
			return AnyView(view.font(nil).fontWeightIfAvailable(.bold))
		case "lineLimit":
			return AnyView(view.lineLimit(number("value").map { Int($0) }))
		case "multilineTextAlignment":
			let side: TextAlignment = string("value") == "center" ? .center : string("value") == "trailing" ? .trailing : .leading
			return AnyView(view.multilineTextAlignment(side))
		case "cornerRadius":
			return AnyView(view.clipShape(RoundedRectangle(cornerRadius: number("value") ?? 0, style: .continuous)))
		case "clipShape":
			return AnyView(view.clipShape(ErasedShape(item["shape"]) ?? ErasedShape { Rectangle().path(in: $0) }))
		case "contentShape":
			return AnyView(view.contentShape(ErasedShape(item["shape"]) ?? ErasedShape { Rectangle().path(in: $0) }))
		case "shadow":
			return AnyView(view.shadow(
				color: swiftColor(item["color"]) ?? Color.black.opacity(0.33),
				radius: number("radius") ?? 0, x: number("x") ?? 0, y: number("y") ?? 0
			))
		case "glassEffect":
			return glass(item, view)
		case "glassEffectID":
			return glassID(string("id") ?? "", view)
		case "buttonStyle":
			return buttonStyle(string("value"), view)
		case "buttonBorderShape":
			return AnyView(view.buttonBorderShape(borderShape(item)))
		case "controlSize":
			return AnyView(view.controlSize(controlSize(string("value"))))
		case "toggleStyle":
			if string("value") == "button" { return AnyView(view.toggleStyle(.button)) }
			return AnyView(view.toggleStyle(.switch))
		case "progressViewStyle":
			if string("value") == "circular" { return AnyView(view.progressViewStyle(.circular)) }
			return AnyView(view.progressViewStyle(.linear))
		case "labelStyle":
			switch string("value") {
			case "iconOnly": return AnyView(view.labelStyle(.iconOnly))
			case "titleOnly": return AnyView(view.labelStyle(.titleOnly))
			default: return AnyView(view.labelStyle(.titleAndIcon))
			}
		case "labelsHidden":
			return AnyView(view.labelsHidden())
		case "imageScale":
			let scale: Image.Scale = string("value") == "small" ? .small : string("value") == "large" ? .large : .medium
			return AnyView(view.imageScale(scale))
		case "disabled":
			return AnyView(view.disabled(flag("value")))
		case "accessibilityLabel":
			return AnyView(view.accessibilityLabel(string("value") ?? ""))
		case "accessibilityHidden":
			return AnyView(view.accessibilityHidden(flag("value")))
		case "accessibilityHeading":
			return AnyView(view.accessibilityAddTraits(.isHeader))
		case "onTapGesture":
			return AnyView(view.onTapGesture { node.send("press", [:]) })
		default:
			return view
		}
	}

	private func font(_ item: [String: Any]) -> Font {
		let weight = fontWeight(item["weight"] as? String)
		if let size = (item["size"] as? NSNumber).map({ CGFloat(truncating: $0) }) {
			return .system(size: size, weight: weight ?? .regular, design: fontDesign(item["design"] as? String))
		}
		let style: Font
		switch item["style"] as? String {
		case "largeTitle": style = .largeTitle
		case "title": style = .title
		case "title2": style = .title2
		case "title3": style = .title3
		case "headline": style = .headline
		case "subheadline": style = .subheadline
		case "callout": style = .callout
		case "footnote": style = .footnote
		case "caption": style = .caption
		case "caption2": style = .caption2
		default: style = .body
		}
		return weight.map(style.weight) ?? style
	}

	private func fontWeight(_ name: String?) -> Font.Weight? {
		switch name {
		case "ultraLight": return .ultraLight
		case "thin": return .thin
		case "light": return .light
		case "regular": return .regular
		case "medium": return .medium
		case "semibold": return .semibold
		case "bold": return .bold
		case "heavy": return .heavy
		case "black": return .black
		default: return nil
		}
	}

	private func fontDesign(_ name: String?) -> Font.Design {
		switch name {
		case "rounded": return .rounded
		case "monospaced": return .monospaced
		case "serif": return .serif
		default: return .default
		}
	}

	private func material(_ name: String?) -> Material? {
		switch name {
		case "ultraThin": return .ultraThinMaterial
		case "thin": return .thinMaterial
		case "regular": return .regularMaterial
		case "thick": return .thickMaterial
		case "ultraThick": return .ultraThickMaterial
		case "bar": return .bar
		default: return nil
		}
	}

	private func controlSize(_ name: String?) -> ControlSize {
		switch name {
		case "mini": return .mini
		case "small": return .small
		case "large": return .large
		case "extraLarge":
			if #available(iOS 17.0, *) { return .extraLarge }
			return .large
		default: return .regular
		}
	}

	private func borderShape(_ item: [String: Any]) -> ButtonBorderShape {
		switch item["value"] as? String {
		case "capsule": return .capsule
		case "circle":
			if #available(iOS 17.0, *) { return .circle }
			return .capsule
		case "roundedRectangle":
			if let radius = (item["cornerRadius"] as? NSNumber).map({ CGFloat(truncating: $0) }) {
				return .roundedRectangle(radius: radius)
			}
			return .roundedRectangle
		default: return .automatic
		}
	}

	private func buttonStyle(_ name: String?, _ view: AnyView) -> AnyView {
		switch name {
		case "bordered": return AnyView(view.buttonStyle(.bordered))
		case "borderedProminent": return AnyView(view.buttonStyle(.borderedProminent))
		case "borderless": return AnyView(view.buttonStyle(.borderless))
		case "plain": return AnyView(view.buttonStyle(.plain))
		case "glass":
			#if compiler(>=6.2)
			if #available(iOS 26.0, *) { return AnyView(view.buttonStyle(.glass)) }
			#endif
			return AnyView(view.buttonStyle(.bordered))
		case "glassProminent":
			#if compiler(>=6.2)
			if #available(iOS 26.0, *) { return AnyView(view.buttonStyle(.glassProminent)) }
			#endif
			return AnyView(view.buttonStyle(.borderedProminent))
		default: return AnyView(view.buttonStyle(.automatic))
		}
	}

	private func glass(_ item: [String: Any], _ view: AnyView) -> AnyView {
		let shape = ErasedShape(item["shape"]) ?? ErasedShape { Capsule().path(in: $0) }
		#if compiler(>=6.2)
		if #available(iOS 26.0, *) {
			var glass: Glass = item["variant"] as? String == "clear" ? .clear : .regular
			if let tint = swiftColor(item["tint"]) { glass = glass.tint(tint) }
			if item["interactive"] as? Bool == true { glass = glass.interactive() }
			return AnyView(view.glassEffect(glass, in: shape))
		}
		#endif
		// Before Liquid Glass, the nearest thing the system has.
		return AnyView(view.background(.regularMaterial, in: shape))
	}

	private func glassID(_ id: String, _ view: AnyView) -> AnyView {
		#if compiler(>=6.2)
		if #available(iOS 26.0, *), let namespace { return AnyView(view.glassEffectID(id, in: namespace)) }
		#endif
		return view
	}
}

private extension View {
	@ViewBuilder func fontWeightIfAvailable(_ weight: Font.Weight) -> some View {
		if #available(iOS 16.0, *) { fontWeight(weight) } else { font(.body.weight(weight)) }
	}
}

/// A shape Svelte named: `capsule`, `circle`, `rectangle`, or a rounded rectangle with its radius.
struct ErasedShape: Shape {
	let make: @Sendable (CGRect) -> Path

	init(_ make: @escaping @Sendable (CGRect) -> Path) { self.make = make }

	init?(_ raw: Any?) {
		let name = raw as? String ?? (raw as? [String: Any])?["shape"] as? String
		let radius = ((raw as? [String: Any])?["cornerRadius"] as? NSNumber).map { CGFloat(truncating: $0) } ?? 0
		switch name {
		case "capsule": make = { Capsule().path(in: $0) }
		case "circle": make = { Circle().path(in: $0) }
		case "ellipse": make = { Ellipse().path(in: $0) }
		case "rectangle": make = { Rectangle().path(in: $0) }
		case "roundedRectangle": make = { RoundedRectangle(cornerRadius: radius, style: .continuous).path(in: $0) }
		default: return nil
		}
	}

	func path(in rect: CGRect) -> Path { make(rect) }
}

/// A color of theme.json, or one of the system's by name, which follows light and dark.
func swiftColor(_ raw: Any?) -> Color? {
	guard let raw = raw as? String else { return nil }
	switch raw {
	case "primary": return .primary
	case "secondary": return .secondary
	case "accent": return .accentColor
	case "clear": return .clear
	case "white": return .white
	case "black": return .black
	case "red": return .red
	case "orange": return .orange
	case "yellow": return .yellow
	case "green": return .green
	case "mint": return .mint
	case "teal": return .teal
	case "cyan": return .cyan
	case "blue": return .blue
	case "indigo": return .indigo
	case "purple": return .purple
	case "pink": return .pink
	case "brown": return .brown
	case "gray": return .gray
	default: return controlColor(raw).map(Color.init(uiColor:))
	}
}

/// Parse the hex and rgb(a) colors accepted in theme.json.
func controlColor(_ raw: Any?) -> UIColor? {
	guard let raw = raw as? String else { return nil }
	if raw.hasPrefix("rgb(") || raw.hasPrefix("rgba(") {
		let hasAlpha = raw.hasPrefix("rgba(")
		guard raw.hasSuffix(")") else { return nil }
		let values = raw.dropFirst(hasAlpha ? 5 : 4).dropLast().split(separator: ",", omittingEmptySubsequences: false)
		let channels = values.compactMap { Double($0.trimmingCharacters(in: .whitespacesAndNewlines)) }
		guard channels.count == values.count, channels.count == (hasAlpha ? 4 : 3),
		      channels.allSatisfy(\.isFinite) else { return nil }
		return UIColor(
			red: CGFloat(min(255, max(0, channels[0])) / 255),
			green: CGFloat(min(255, max(0, channels[1])) / 255),
			blue: CGFloat(min(255, max(0, channels[2])) / 255),
			alpha: hasAlpha ? CGFloat(min(1, max(0, channels[3]))) : 1
		)
	}
	guard raw.hasPrefix("#") else { return nil }
	var hex = String(raw.dropFirst())
	if hex.count == 3 || hex.count == 4 { hex = hex.map { String(repeating: $0, count: 2) }.joined() }
	if hex.count == 6 { hex += "ff" }
	guard hex.count == 8, let rgb = UInt32(hex, radix: 16) else { return nil }
	return UIColor(
		red: CGFloat((rgb >> 24) & 255) / 255,
		green: CGFloat((rgb >> 16) & 255) / 255,
		blue: CGFloat((rgb >> 8) & 255) / 255,
		alpha: CGFloat(rgb & 255) / 255
	)
}
