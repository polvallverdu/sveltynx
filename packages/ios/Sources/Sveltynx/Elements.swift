import Lynx

/// The elements Lynx's own package does not have, and the ones that differ.
enum Elements {
	static func register(in config: LynxConfig) {
		config.registerUI(ViewElement.self, withName: "view")
		config.registerUI(TextElement.self, withName: "text")
		// Lynx does not look for its own one, which measures the text, once the element is another.
		config.registerShadowNode(LynxTextShadowNode.self, withName: "text")
		config.registerUI(ScreenStack.self, withName: "native-stack")
		config.registerUI(Screen.self, withName: "native-screen")
		config.registerUI(ScreenHeader.self, withName: "native-screen-header")
		config.registerUI(Drawer.self, withName: "native-drawer")
		config.registerUI(BackHandler.self, withName: "native-back")
		config.registerUI(Icon.self, withName: "native-icon")
		config.registerUI(SwiftHost.self, withName: "native-swift-host")
		config.registerShadowNode(SwiftHostShadow.self, withName: "native-swift-host")
		config.registerUI(SwiftNode.self, withName: "native-swift-node")
		config.registerUI(TabBar.self, withName: "native-tab-bar")
		ScreenReader.followRows
	}
}
