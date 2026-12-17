import Lynx
import SwiftUI
import UIKit

/// The control draws into the box measured by Lynx. Button and toggle labels made with
/// snippets are laid out by Lynx in front of the hosted control.
final class SwiftUIControl: LynxUI<SwiftUIControlView> {
	override func createView() -> SwiftUIControlView? {
		let control = SwiftUIControlView()
		control.tap = { [weak self] in
			guard let self else { return }
			context?.eventEmitter?.send(LynxDetailEvent(name: "press", targetSign: sign, detail: nil))
			sendTap()
		}
		control.change = { [weak self] value in
			guard let self else { return }
			context?.eventEmitter?.send(LynxDetailEvent(name: "change", targetSign: sign, detail: ["isOn": value]))
			sendTap()
		}
		return control
	}

	@objc(__lynx_prop_config__swift_ui_options)
	class func optionsConfig() -> [String] { ["options", "setOptions", "NSDictionary*"] }

	@objc(setOptions:requestReset:)
	func setOptions(_ options: NSDictionary?, requestReset: Bool) {
		view().options = requestReset ? [:] : options as? [String: Any] ?? [:]
	}

	private func sendTap() {
		guard let root = context?.rootView, eventSet()?[LynxEventTap] != nil else { return }
		let control = view()
		let middle = CGPoint(x: control.bounds.midX, y: control.bounds.midY)
		let point = control.convert(middle, to: root)
		let event = LynxTouchEvent(name: LynxEventTap, targetTag: sign, clientPoint: point, pagePoint: point, viewPoint: middle)
		event.eventTarget = self
		event.timestamp = Date().timeIntervalSince1970
		context?.eventEmitter?.dispatchTouchEvent(event)
	}
}

final class SwiftUIControlView: UIView {
	private let host = UIHostingController(rootView: AnyView(EmptyView()))
	var options: [String: Any] = [:] { didSet { refresh() } }
	var tap: (() -> Void)?
	var change: ((Bool) -> Void)?

	override init(frame: CGRect) {
		super.init(frame: frame)
		host.view.backgroundColor = .clear
		host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
		host.view.frame = bounds
		addSubview(host.view)
	}

	required init?(coder: NSCoder) { nil }

	override func didMoveToSuperview() {
		super.didMoveToSuperview()
		attachHost()
	}

	override func didMoveToWindow() {
		super.didMoveToWindow()
		attachHost()
	}

	private func attachHost() {
		var next = next
		while next != nil, !(next is UIViewController) { next = next?.next }
		let parent = window == nil ? nil : next as? UIViewController
		guard host.parent !== parent else { return }
		host.willMove(toParent: nil)
		host.removeFromParent()
		if let parent {
			parent.addChild(host)
			host.didMove(toParent: parent)
		}
	}

	// The overlaid Lynx label is visual. The native control owns touches and accessibility.
	override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
		guard !isHidden, alpha > 0.01, isUserInteractionEnabled, bounds.contains(point) else { return nil }
		return host.view.hitTest(convert(point, to: host.view), with: event)
	}

	private func refresh() {
		accessibilityElements = hasOverlayButton ? nil : [host.view as Any]
		host.rootView = AnyView(
			control
				.tint(controlColor(options["tint"]).map(Color.init(uiColor:)))
				.disabled(options["disabled"] as? Bool ?? false)
		)
		switch options["scheme"] as? String {
		case "dark": overrideUserInterfaceStyle = .dark
		case "light": overrideUserInterfaceStyle = .light
		default: overrideUserInterfaceStyle = .unspecified
		}
	}

	private var hasOverlayButton: Bool {
		options["kind"] as? String == "button" && options["overlay"] as? Bool == true
	}

	override var isAccessibilityElement: Bool {
		get { hasOverlayButton }
		set { super.isAccessibilityElement = newValue }
	}

	override var accessibilityLabel: String? {
		get {
			guard hasOverlayButton else { return super.accessibilityLabel }
			if let name = options["accessibilityLabel"] as? String { return name }
			if !title.isEmpty { return title }
			let labels = subviews.filter { $0 !== host.view }.compactMap { $0.accessibilityLabel ?? $0.textInside }
			return labels.joined(separator: ", ").spoken
		}
		set { super.accessibilityLabel = newValue }
	}

	override var accessibilityTraits: UIAccessibilityTraits {
		get {
			guard hasOverlayButton else { return super.accessibilityTraits }
			return options["disabled"] as? Bool == true ? [.button, .notEnabled] : .button
		}
		set { super.accessibilityTraits = newValue }
	}

	override func accessibilityActivate() -> Bool {
		guard hasOverlayButton else { return super.accessibilityActivate() }
		guard options["disabled"] as? Bool != true else { return false }
		tap?()
		return true
	}

	private var title: String { options["label"] as? String ?? "" }
	private var systemImage: String? { options["systemImage"] as? String }
	private var spokenTitle: String { options["accessibilityLabel"] as? String ?? title }

	@ViewBuilder private var label: some View {
		if let systemImage {
			Label(title, systemImage: systemImage)
		} else {
			Text(title)
		}
	}

	@ViewBuilder private var control: some View {
		switch options["kind"] as? String {
		case "button":
			styledButton
		case "toggle":
			if options["variant"] as? String == "button" {
				toggle.toggleStyle(.button)
			} else {
				toggle.toggleStyle(.switch)
			}
		case "progress":
			if options["variant"] as? String == "circular" {
				progress.progressViewStyle(.circular).controlSize(progressSize)
			} else if options["variant"] as? String == "linear" {
				if options["value"] == nil || options["value"] is NSNull {
					IndeterminateBar(label: spokenTitle)
				} else {
					progress.progressViewStyle(.linear)
				}
			} else {
				progress
			}
		case "text":
			label
				.foregroundColor(controlColor(options["tint"]).map(Color.init(uiColor:)))
				.accessibilityLabel(spokenTitle)
		default:
			EmptyView()
		}
	}

	private var button: some View {
		let role: ButtonRole? = switch options["role"] as? String {
		case "destructive": .destructive
		case "cancel": .cancel
		default: nil
		}
		return Button(role: role, action: { [weak self] in self?.tap?() }) {
			Group {
				if hasOverlayButton {
					if let systemImage {
						Image(systemName: systemImage)
							.frame(maxWidth: .infinity, alignment: .leading)
					} else {
						Color.clear
					}
				} else if title.isEmpty, let systemImage {
					Image(systemName: systemImage)
				} else {
					label
				}
			}
			.foregroundColor(controlColor(options["foreground"]).map(Color.init(uiColor:)))
			.frame(maxWidth: .infinity, maxHeight: .infinity)
			.contentShape(Rectangle())
		}
		.accessibilityLabel(spokenTitle)
	}

	@ViewBuilder private var styledButton: some View {
		switch options["variant"] as? String {
		case "bordered": button.buttonStyle(.bordered)
		case "borderedProminent": button.buttonStyle(.borderedProminent)
		case "borderless": button.buttonStyle(.borderless)
		case "plain": button.buttonStyle(.plain)
		case "glass":
			#if compiler(>=6.2)
			if #available(iOS 26.0, *) { button.buttonStyle(.glass) } else { button.buttonStyle(.bordered) }
			#else
			button.buttonStyle(.bordered)
			#endif
		case "glassProminent":
			#if compiler(>=6.2)
			if #available(iOS 26.0, *) { button.buttonStyle(.glassProminent) } else { button.buttonStyle(.borderedProminent) }
			#else
			button.buttonStyle(.borderedProminent)
			#endif
		default: button
		}
	}

	private var toggle: some View {
		let binding = Binding(
			get: { [weak self] in self?.options["isOn"] as? Bool ?? false },
			set: { [weak self] value in
				self?.options["isOn"] = value
				self?.change?(value)
			}
		)
		return Toggle(isOn: binding) {
			if options["overlay"] as? Bool == true {
				Color.clear
			} else if title.isEmpty, let systemImage {
				Image(systemName: systemImage)
			} else {
				label
			}
		}
			.labelsHiddenWhen(title.isEmpty && systemImage == nil)
			.accessibilityLabel(spokenTitle)
	}

	private var progressSize: ControlSize {
		let size = options["size"] as? Double ?? 24
		if size <= 16 { return .small }
		if size >= 32 { return .large }
		return .regular
	}

	@ViewBuilder private var progress: some View {
		if let value = options["value"] as? Double {
			ProgressView(title, value: min(1, max(0, value.isFinite ? value : 0)))
				.accessibilityLabel(spokenTitle)
		} else {
			ProgressView(title).accessibilityLabel(spokenTitle)
		}
	}
}

private struct IndeterminateBar: View {
	@Environment(\.accessibilityReduceMotion) private var reduceMotion
	let label: String

	var body: some View {
		TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduceMotion)) { time in
			let phase = time.date.timeIntervalSinceReferenceDate * .pi
			let value = reduceMotion ? 0.5 : 0.5 - cos(phase) * 0.3
			ProgressView(value: value)
				.progressViewStyle(.linear)
				.accessibilityLabel(label)
				.accessibilityValue(Text("In progress"))
		}
	}
}

private extension View {
	@ViewBuilder func labelsHiddenWhen(_ hidden: Bool) -> some View {
		if hidden { labelsHidden() } else { self }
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
