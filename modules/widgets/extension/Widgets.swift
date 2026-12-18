import ActivityKit
import SwiftUI
import WidgetKit

/// One moment of a widget: its props, as the app or its timeline gave them.
struct SveltynxEntry: TimelineEntry {
	let date: Date
	let props: SveltynxJSON
	let isPlaceholder: Bool
}

/// The timeline that the app wrote to the App Group. Only the app changes it, so iOS waits for it.
struct SveltynxProvider: TimelineProvider {
	let name: String

	func placeholder(in context: Context) -> SveltynxEntry { SveltynxEntry(date: Date(), props: .null, isPlaceholder: true) }

	func getSnapshot(in context: Context, completion: @escaping (SveltynxEntry) -> Void) {
		completion(entries().last(where: { $0.date <= Date() }) ?? entries().first ?? placeholder(in: context))
	}

	func getTimeline(in context: Context, completion: @escaping (Timeline<SveltynxEntry>) -> Void) {
		let now = Date()
		var list = entries()
		// The one that has begun shows from now on; those after it at their dates.
		if let index = list.lastIndex(where: { $0.date <= now }) {
			list = [SveltynxEntry(date: now, props: list[index].props, isPlaceholder: false)] + list[(index + 1)...]
		}
		completion(Timeline(entries: list.isEmpty ? [placeholder(in: context)] : list, policy: .never))
	}

	private func entries() -> [SveltynxEntry] {
		SveltynxWidgetStore.timeline(name).map { SveltynxEntry(date: $0.date, props: .parse($0.props), isPlaceholder: false) }
	}
}

private func familyName(_ family: WidgetFamily) -> String {
	switch family {
	case .systemSmall: return "systemSmall"
	case .systemMedium: return "systemMedium"
	case .systemLarge, .systemExtraLarge: return "systemLarge"
	case .accessoryCircular: return "accessoryCircular"
	case .accessoryRectangular: return "accessoryRectangular"
	case .accessoryInline: return "accessoryInline"
	#if compiler(>=6.4)
	case .systemExtraLargePortrait: return "systemLarge"
	#endif
	@unknown default: return "systemSmall"
	}
}

/// A widget's template for its family, filled in with the entry's props.
struct SveltynxWidgetView: View {
	let name: String
	let entry: SveltynxEntry
	@Environment(\.widgetFamily) private var family

	var body: some View {
		let template = SveltynxWidgetStore.template(name)[familyName(family)]
		let node = template.isNull || entry.isPlaceholder ? nil : SveltynxTemplate.resolve(template, entry.props)
		let background = node.flatMap { sveltynxColor($0["background"]) }
		let content = Group {
			if let node {
				SveltynxDraw(node: strip(node, "background"))
					.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
			} else {
				Text(Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String ?? name)
					.font(.headline)
					.redacted(reason: entry.isPlaceholder ? .placeholder : [])
			}
		}
		.widgetURL(node?["link"].string.flatMap { URL(string: $0) })
		if #available(iOS 17.0, *) {
			content.containerBackground(for: .widget) { background ?? Color(UIColor.systemBackground) }
		} else {
			content.background(background ?? Color(UIColor.systemBackground))
		}
	}
}

/// The root's background goes behind the whole widget, and its link is the widget's.
private func strip(_ node: SveltynxJSON, _ key: String) -> SveltynxJSON {
	guard case var .object(values) = node else { return node }
	values[key] = nil
	if key == "background" { values["link"] = nil }
	return .object(values)
}

/// Every Live Activity of the app: the template its `name` has, filled in with its state.
struct SveltynxLiveActivity: Widget {
	var body: some WidgetConfiguration {
		ActivityConfiguration(for: SveltynxActivityAttributes.self) { context in
			part(context, "banner")
				.frame(maxWidth: .infinity, alignment: .leading)
				.widgetURL(context.attributes.url.flatMap { URL(string: $0) })
		} dynamicIsland: { context in
			DynamicIsland {
				DynamicIslandExpandedRegion(.leading) { part(context, "expandedLeading") }
				DynamicIslandExpandedRegion(.center) { part(context, "expandedCenter") }
				DynamicIslandExpandedRegion(.trailing) { part(context, "expandedTrailing") }
				DynamicIslandExpandedRegion(.bottom) { part(context, "expandedBottom") }
			} compactLeading: {
				part(context, "compactLeading")
			} compactTrailing: {
				part(context, "compactTrailing")
			} minimal: {
				part(context, "minimal")
			}
			.widgetURL(context.attributes.url.flatMap { URL(string: $0) })
		}
	}

	@ViewBuilder
	private func part(_ context: ActivityViewContext<SveltynxActivityAttributes>, _ key: String) -> some View {
		let template = SveltynxWidgetStore.activityTemplate(context.attributes.name)[key]
		if template.isNull {
			EmptyView()
		} else {
			SveltynxDraw(node: SveltynxTemplate.resolve(template, context.state.props))
		}
	}
}
