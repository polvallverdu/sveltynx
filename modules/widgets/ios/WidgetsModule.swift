import Foundation
import Sveltynx
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif

final class WidgetsModule: NativeModule {
	private var watchers: [String: Task<Void, Never>] = [:]
	private var pushToStart: Task<Void, Never>?
	private static var tokens: [String: String] = [:]

	private static var pushEnabled: Bool {
		Bundle.main.object(forInfoDictionaryKey: "SveltynxWidgetsPush") as? Bool ?? false
	}

	override func define() {
		function("sharedDirectory") { _ in SveltynxWidgetStore.directory?.absoluteString ?? "" }

		asyncFunction("updateTimeline") { args in
			let name = try args.string(0)
			let list = try args.list(2)
			var entries: [SveltynxWidgetStore.Entry] = []
			for index in 0 ..< list.count {
				let entry = try list.options(index)
				entries.append(.init(date: Date(timeIntervalSince1970: try entry.double("date") / 1000), props: try entry.string("props")))
			}
			try Self.needGroup()
			SveltynxWidgetStore.save(name, template: try args.string(1), timeline: entries)
			WidgetCenter.shared.reloadTimelines(ofKind: name)
			return nil
		}

		asyncFunction("getTimeline") { args in
			SveltynxWidgetStore.timeline(try args.string(0)).map {
				["date": $0.date.timeIntervalSince1970 * 1000, "props": $0.props] as [String: Any]
			}
		}

		asyncFunction("reload") { args in
			let name = try args.string(0)
			SveltynxWidgetStore.save(name, template: try args.string(1), timeline: nil)
			WidgetCenter.shared.reloadTimelines(ofKind: name)
			return nil
		}

		asyncFunction("reloadAll") { _ in
			WidgetCenter.shared.reloadAllTimelines()
			return nil
		}

		asyncFunction("instances") { args in
			let name = try args.string(0)
			let found: [WidgetInfo] = try await withCheckedThrowingContinuation { done in
				WidgetCenter.shared.getCurrentConfigurations { done.resume(with: $0) }
			}
			return found.filter { $0.kind == name }.map { ["family": Self.familyName($0.family)] }
		}

		// iOS lets only the user add a widget.
		asyncFunction("requestPin") { _ in false }

		function("saveActivityTemplates") { args in
			let templates = try args.options(0)
			for name in templates.keys { SveltynxWidgetStore.saveActivityTemplate(name, try templates.string(name)) }
			return nil
		}

		asyncFunction("startActivity") { [weak self] args in
			let name = try args.string(0)
			try Self.needGroup()
			SveltynxWidgetStore.saveActivityTemplate(name, try args.string(1))
			let props = SveltynxJSON.parse(try args.string(2))
			let url = try args.stringOrNil(3)
			guard #available(iOS 16.2, *) else {
				throw ModuleError("ERR_LIVE_ACTIVITY_UNAVAILABLE", "Live Activities need iOS 16.2")
			}
			let activity = try Activity.request(
				attributes: SveltynxActivityAttributes(name: name, url: url),
				content: ActivityContent(state: .init(props: props), staleDate: nil),
				pushType: Self.pushEnabled ? .token : nil
			)
			self?.watch(activity)
			return activity.id
		}

		asyncFunction("updateActivity") { args in
			guard #available(iOS 16.2, *) else { return nil }
			let activity = try Self.activity(try args.string(0))
			await activity.update(ActivityContent(state: .init(props: .parse(try args.string(1))), staleDate: nil))
			return nil
		}

		asyncFunction("endActivity") { args in
			guard #available(iOS 16.2, *) else { return nil }
			let id = try args.string(0)
			guard let activity = Activity<SveltynxActivityAttributes>.activities.first(where: { $0.id == id }) else { return nil }
			let policy: ActivityUIDismissalPolicy
			switch try args.stringOrNil(1) {
			case "immediate": policy = .immediate
			case "after": policy = .after(Date(timeIntervalSince1970: try args.double(2) / 1000))
			default: policy = .default
			}
			let content = try args.stringOrNil(3).map { ActivityContent(state: SveltynxActivityAttributes.ContentState(props: .parse($0)), staleDate: nil) }
			await activity.end(content, dismissalPolicy: policy)
			return nil
		}

		function("activities") { args in
			let name = try args.string(0)
			guard #available(iOS 16.2, *) else { return [String]() }
			return Activity<SveltynxActivityAttributes>.activities
				.filter { $0.attributes.name == name && ($0.activityState == .active || $0.activityState == .stale) }
				.map(\.id)
		}

		asyncFunction("activityPushToken") { args in Self.tokens[try args.string(0)] }

		function("activitiesEnabled") { _ in
			guard #available(iOS 16.2, *) else { return false }
			return ActivityAuthorizationInfo().areActivitiesEnabled
		}

		/// For the checks: what iOS says of it.
		function("activityState") { args in
			let id = try args.string(0)
			guard #available(iOS 16.2, *),
				let activity = Activity<SveltynxActivityAttributes>.activities.first(where: { $0.id == id })
			else { return ["shown": false] }
			return ["shown": activity.activityState == .active, "state": activity.content.state.props.text] as [String: Any]
		}
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "pushToStartToken" else { return }
		pushToStart?.cancel()
		pushToStart = nil
		guard observed, #available(iOS 17.2, *) else { return }
		pushToStart = Task { [weak self] in
			for await token in Activity<SveltynxActivityAttributes>.pushToStartTokenUpdates {
				let hex = token.map { String(format: "%02x", $0) }.joined()
				await MainActor.run { self?.emit("pushToStartToken", hex) }
			}
		}
	}

	override func onDestroy() {
		pushToStart?.cancel()
		for task in watchers.values { task.cancel() }
	}

	@available(iOS 16.2, *)
	private func watch(_ activity: Activity<SveltynxActivityAttributes>) {
		guard Self.pushEnabled else { return }
		let id = activity.id
		watchers[id] = Task { [weak self] in
			for await token in activity.pushTokenUpdates {
				let hex = token.map { String(format: "%02x", $0) }.joined()
				await MainActor.run {
					Self.tokens[id] = hex
					self?.emit("token:\(id)", hex)
				}
			}
		}
	}

	@available(iOS 16.2, *)
	private static func activity(_ id: String) throws -> Activity<SveltynxActivityAttributes> {
		guard let activity = Activity<SveltynxActivityAttributes>.activities.first(where: { $0.id == id }),
			activity.activityState == .active || activity.activityState == .stale
		else { throw ModuleError("ERR_LIVE_ACTIVITY_ENDED", "The Live Activity has ended") }
		return activity
	}

	private static func needGroup() throws {
		if SveltynxWidgetStore.defaults == nil {
			throw ModuleError("ERR_WIDGETS_NO_APP_GROUP", "The app has no App Group for its widgets. Run \"sveltynx ios\" again")
		}
	}

	private static func familyName(_ family: WidgetFamily) -> String {
		switch family {
		case .systemSmall: return "systemSmall"
		case .systemMedium: return "systemMedium"
		case .systemLarge: return "systemLarge"
		case .systemExtraLarge: return "systemExtraLarge"
		default:
			if #available(iOS 16.0, *) {
				switch family {
				case .accessoryCircular: return "accessoryCircular"
				case .accessoryRectangular: return "accessoryRectangular"
				case .accessoryInline: return "accessoryInline"
				default: break
				}
			}
			return "unknown"
		}
	}
}
