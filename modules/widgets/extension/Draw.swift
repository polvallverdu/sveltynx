// The widget extension: "sveltynx ios" joins this folder and ios/Shared into one file of its target.
import SwiftUI
import UIKit
import WidgetKit

/// How an element is placed: what its parent lets it grow along.
enum SveltynxAxis { case vertical, horizontal, none }

private let namedColors: [String: Color] = [
	"clear": .clear, "white": .white, "black": .black, "gray": .gray, "red": .red, "orange": .orange,
	"yellow": .yellow, "green": .green, "blue": .blue, "purple": .purple, "pink": .pink,
]

private func uiColor(_ text: String) -> UIColor? {
	var digits = text
	guard digits.hasPrefix("#") else { return nil }
	digits.removeFirst()
	guard let value = UInt64(digits, radix: 16) else { return nil }
	switch digits.count {
	case 6:
		return UIColor(red: CGFloat((value >> 16) & 0xFF) / 255, green: CGFloat((value >> 8) & 0xFF) / 255, blue: CGFloat(value & 0xFF) / 255, alpha: 1)
	case 8:
		return UIColor(red: CGFloat((value >> 24) & 0xFF) / 255, green: CGFloat((value >> 16) & 0xFF) / 255, blue: CGFloat((value >> 8) & 0xFF) / 255, alpha: CGFloat(value & 0xFF) / 255)
	default: return nil
	}
}

/// A color of a template: `#rrggbb`, `{light, dark}`, or a name.
func sveltynxColor(_ value: SveltynxJSON) -> Color? {
	switch value {
	case let .string(text):
		switch text {
		case "primary": return .primary
		case "secondary": return .secondary
		case "accent": return .accentColor
		case "background": return Color(UIColor.systemBackground)
		default: return namedColors[text] ?? uiColor(text).map { Color($0) }
		}
	case .object:
		guard let light = value["light"].string.flatMap({ uiColor($0) ?? namedColors[$0].map { UIColor($0) } }),
			let dark = value["dark"].string.flatMap({ uiColor($0) ?? namedColors[$0].map { UIColor($0) } })
		else { return nil }
		return Color(UIColor { $0.userInterfaceStyle == .dark ? dark : light })
	default: return nil
	}
}

/// Draws a filled-in template.
struct SveltynxDraw: View {
	let node: SveltynxJSON
	var axis: SveltynxAxis = .none

	var body: some View {
		element.modifier(SveltynxStyle(node: node, axis: axis))
			// SwiftUI would offer a spacer as much as the text beside it, and cut the text off.
			.layoutPriority(node["t"].string == "spacer" && node["size"].number == nil ? -1 : 0)
	}

	private var children: [SveltynxJSON] { node["c"].list }
	private var spacing: CGFloat? { node["spacing"].number.map { CGFloat($0) } }

	@ViewBuilder private var element: some View {
		switch node["t"].string {
		case "column":
			VStack(alignment: horizontal, spacing: spacing ?? 0) {
				ForEach(Array(children.enumerated()), id: \.offset) { SveltynxDraw(node: $0.element, axis: .vertical) }
			}
		case "row":
			HStack(alignment: vertical, spacing: spacing ?? 0) {
				ForEach(Array(children.enumerated()), id: \.offset) { SveltynxDraw(node: $0.element, axis: .horizontal) }
			}
		case "stack":
			ZStack(alignment: stackAlignment) {
				ForEach(Array(children.enumerated()), id: \.offset) { SveltynxDraw(node: $0.element) }
			}
		case "text":
			Text(node["v"].formatted)
				.font(font)
				.foregroundColor(sveltynxColor(node["color"]) ?? .primary)
				.lineLimit(node["lines"].number.map { Int($0) })
				.multilineTextAlignment(textAlignment)
		case "image":
			if let path = node["v"].string.flatMap({ URL(string: $0)?.path ?? $0 }), let image = UIImage(contentsOfFile: path) {
				Image(uiImage: image).resizable().aspectRatio(contentMode: node["fit"].string == "cover" ? .fill : .fit)
			}
		case "spacer":
			if let size = node["size"].number {
				Color.clear.frame(width: axis == .horizontal ? CGFloat(size) : nil, height: axis == .horizontal ? nil : CGFloat(size))
			} else {
				Spacer(minLength: 0)
			}
		case "progress":
			ProgressView(value: min(max(node["v"].number ?? 0, 0), 1))
				.progressViewStyle(.linear)
				.tint(sveltynxColor(node["color"]) ?? .accentColor)
		case "timer":
			timer.font(font).foregroundColor(sveltynxColor(node["color"]) ?? .primary).monospacedDigit()
				.lineLimit(node["lines"].number.map { Int($0) })
				.multilineTextAlignment(textAlignment)
		default:
			EmptyView()
		}
	}

	@ViewBuilder private var timer: some View {
		let date = node["v"].date ?? Date()
		if node["style"].string == "relative" {
			Text(date, style: .relative)
		} else if date > Date(), #available(iOS 16.0, *) {
			// Stops at zero, where `.timer` would count up again.
			Text(timerInterval: Date() ... date, countsDown: true)
		} else {
			Text(date, style: .timer)
		}
	}

	private var font: Font {
		let size = CGFloat(node["size"].number ?? 14)
		let weight: Font.Weight = switch node["weight"].string {
		case "medium": .medium
		case "semibold": .semibold
		case "bold": .bold
		default: .regular
		}
		let design: Font.Design = switch node["design"].string {
		case "monospaced": .monospaced
		case "rounded": .rounded
		default: .default
		}
		return .system(size: size, weight: weight, design: design)
	}

	private var horizontal: HorizontalAlignment {
		switch node["align"].string {
		case "center": .center
		case "end": .trailing
		default: .leading
		}
	}

	private var vertical: VerticalAlignment {
		switch node["align"].string {
		case "start": .top
		case "end": .bottom
		default: .center
		}
	}

	private var stackAlignment: Alignment {
		switch node["align"].string {
		case "start": .topLeading
		case "end": .bottomTrailing
		default: .center
		}
	}

	private var textAlignment: TextAlignment {
		switch node["align"].string {
		case "center": .center
		case "end": .trailing
		default: .leading
		}
	}
}

/// The style that every element has: size, growth, padding, background, corners and a link.
struct SveltynxStyle: ViewModifier {
	let node: SveltynxJSON
	let axis: SveltynxAxis

	func body(content: Content) -> some View {
		let width = node["width"]
		let height = node["height"]
		let grow = node["grow"] == .bool(true)
		let framed = content
			.frame(width: width.number.map { CGFloat($0) }, height: height.number.map { CGFloat($0) })
			.frame(
				maxWidth: width.string == "fill" || (grow && axis == .horizontal) ? .infinity : nil,
				maxHeight: height.string == "fill" || (grow && axis == .vertical) ? .infinity : nil,
				alignment: .topLeading
			)
			.padding(padding)
			.background(sveltynxColor(node["background"]) ?? .clear)
			.clipShape(RoundedRectangle(cornerRadius: CGFloat(node["radius"].number ?? 0), style: .continuous))
		if let link = node["link"].string.flatMap({ URL(string: $0) }) {
			Link(destination: link) { framed }
		} else {
			framed
		}
	}

	private var padding: EdgeInsets {
		let value = node["padding"]
		if let all = value.number.map({ CGFloat($0) }) { return EdgeInsets(top: all, leading: all, bottom: all, trailing: all) }
		let list = value.list
		if list.count == 2 {
			let vertical = CGFloat(list[0].number ?? 0)
			let horizontal = CGFloat(list[1].number ?? 0)
			return EdgeInsets(top: vertical, leading: horizontal, bottom: vertical, trailing: horizontal)
		}
		return EdgeInsets(
			top: CGFloat(value["top"].number ?? 0),
			leading: CGFloat(value["start"].number ?? 0),
			bottom: CGFloat(value["bottom"].number ?? 0),
			trailing: CGFloat(value["end"].number ?? 0)
		)
	}
}
