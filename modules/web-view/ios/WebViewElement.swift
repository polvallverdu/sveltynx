import Lynx
import Sveltynx
import UIKit

/// The phone's half of `<WebView>`. The source and the settings come as JSON.
final class WebViewElement: LynxUI<WebHost> {
	override func createView() -> WebHost? {
		let view = WebHost()
		view.send = { [weak self] event, detail in self?.send(event, detail) }
		return view
	}

	@objc(__lynx_prop_config__web_view_source)
	class func sourceConfig() -> [String] { ["source", "setSource", "NSString*"] }

	@objc(__lynx_prop_config__web_view_settings)
	class func settingsConfig() -> [String] { ["settings", "setSettings", "NSString*"] }

	@objc(__lynx_prop_config__web_view_listens)
	class func listensConfig() -> [String] { ["listens", "setListens", "NSString*"] }

	@objc(setSource:requestReset:)
	func setSource(_ source: String?, requestReset: Bool) {
		view().source = requestReset ? nil : source
		view().needsUpdate()
	}

	@objc(setSettings:requestReset:)
	func setSettings(_ settings: String?, requestReset: Bool) {
		let data = (requestReset ? nil : settings)?.data(using: .utf8) ?? Data("{}".utf8)
		view().settings = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
		view().needsUpdate()
	}

	@objc(setListens:requestReset:)
	func setListens(_ listens: String?, requestReset: Bool) {
		view().listens = Set((requestReset ? "" : listens ?? "").split(separator: ",").map(String.init))
		view().needsUpdate()
	}
}
