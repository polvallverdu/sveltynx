// Shared by the app's module and the widget extension. ActivityKit finds the type by its name, which
// is also the `attributes-type` of a server's push that starts one.
import Foundation
#if canImport(ActivityKit)
import ActivityKit

/// The one kind of Live Activity of every Sveltynx app. `name` says which layout it has.
@available(iOS 16.1, *)
struct SveltynxActivityAttributes: ActivityAttributes {
	/// The props, as any JSON object: a server's `content-state` is the props themselves.
	struct ContentState: Codable, Hashable {
		var props: SveltynxJSON

		init(props: SveltynxJSON) { self.props = props }
		init(from decoder: Decoder) throws { props = try SveltynxJSON(from: decoder) }
		func encode(to encoder: Encoder) throws { try props.encode(to: encoder) }
	}

	var name: String
	var url: String?
}
#endif
