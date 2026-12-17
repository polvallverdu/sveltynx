import Lynx

/// The elements Lynx's own package does not have.
enum Elements {
	static func register(in config: LynxConfig) {
		config.registerUI(ScreenStack.self, withName: "native-stack")
		config.registerUI(Screen.self, withName: "native-screen")
		config.registerUI(Drawer.self, withName: "native-drawer")
		config.registerUI(BackHandler.self, withName: "native-back")
		config.registerUI(Icon.self, withName: "native-icon")
	}
}
