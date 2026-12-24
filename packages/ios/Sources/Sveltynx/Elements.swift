import Lynx
import XElement

/// The elements Lynx's own package does not have, and the ones that differ.
enum Elements {
	static func register(in config: LynxConfig) {
		config.registerUI(ViewElement.self, withName: "view")
		config.registerUI(TextElement.self, withName: "text")
		// Lynx does not look for its own ones, which measure the text, once the element is another.
		config.registerShadowNode(LynxTextShadowNode.self, withName: "text")
		config.registerUI(InputElement.self, withName: "input")
		config.registerShadowNode(LynxUIInputShadowNode.self, withName: "input")
		config.registerUI(TextareaElement.self, withName: "textarea")
		config.registerShadowNode(LynxUITextAreaShadowNode.self, withName: "textarea")
		config.registerUI(ScrollElement.self, withName: "scroll-view")
		config.registerUI(ScreenStack.self, withName: "native-stack")
		config.registerUI(Screen.self, withName: "native-screen")
		if #available(iOS 18, *) { config.registerUI(TabScreens.self, withName: "native-tabs") }
		config.registerUI(ScreenHeader.self, withName: "native-screen-header")
		config.registerUI(Drawer.self, withName: "native-drawer")
		config.registerUI(BackHandler.self, withName: "native-back")
		config.registerUI(Icon.self, withName: "native-icon")
		config.registerUI(Blur.self, withName: "native-blur")
		config.registerUI(SwiftHost.self, withName: "native-swift-host")
		config.registerShadowNode(SwiftHostShadow.self, withName: "native-swift-host")
		config.registerUI(SwiftNode.self, withName: "native-swift-node")
		config.registerUI(TabBar.self, withName: "native-tab-bar")
		config.registerUI(Slider.self, withName: "native-slider")
		for (tag, name) in classes {
			guard let type = NSClassFromString(name) else {
				NSLog("sveltynx: the app has no class %@ for <%@>", name, tag)
				continue
			}
			config.registerUI(type, withName: tag)
		}
		ScreenReader.followRows
	}

	/// The class of each element that a module brings, which `sveltynx ios` wrote from the packages'
	/// manifests.
	private static let classes =
		Bundle.main.object(forInfoDictionaryKey: "SveltynxElements") as? [String: String] ?? [:]
}

/// What the element of a module has. Its package's manifest has its class, under the tag, which
/// needs a hyphen:
///
/// ```swift
/// final class Chart: LynxUI<ChartView> {
/// 	override func createView() -> ChartView? { ChartView() }
///
/// 	@objc(__lynx_prop_config__chart_values)
/// 	class func valuesConfig() -> [String] { ["values", "setValues", "NSArray*"] }
///
/// 	@objc(setValues:requestReset:)
/// 	func setValues(_ values: NSArray?, requestReset: Bool) { view().values = requestReset ? nil : values }
/// }
/// ```
extension LynxUI {
	/// Calls `on<event>` of the element. The handler finds `detail` in `event.detail`.
	@objc(sveltynx_send:detail:)
	public func send(_ event: String, _ detail: [String: Any] = [:]) {
		context?.eventEmitter?.send(LynxDetailEvent(name: event, targetSign: sign, detail: detail))
	}

	/// The module with this name, which is the same one that JavaScript talks to.
	@objc(sveltynx_module:)
	public func module(_ name: String) -> NativeModule? {
		guard let page = context?.rootView else { return nil }
		return try? ModuleHost.hosts.object(forKey: page)?.find(name)
	}
}
