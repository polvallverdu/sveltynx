import Sveltynx
import UIKit

final class BrightnessModule: NativeModule {
	override func define() {
		asyncFunction("getPermissions") { _ in Self.permissionResponse("granted") }
		asyncFunction("requestPermissions") { _ in Self.permissionResponse("granted") }
		asyncFunction("getBrightness", on: { _ in .main }) { _ in UIScreen.main.brightness }
		asyncFunction("setBrightness", on: { _ in .main }) { args in
			UIScreen.main.brightness = try args.double(0)
			return nil
		}
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "change" else { return }
		if observed {
			NotificationCenter.default.addObserver(
				self, selector: #selector(brightnessChanged),
				name: UIScreen.brightnessDidChangeNotification, object: nil
			)
		} else {
			NotificationCenter.default.removeObserver(self, name: UIScreen.brightnessDidChangeNotification, object: nil)
		}
	}

	@objc private func brightnessChanged() {
		emit("change", ["brightness": UIScreen.main.brightness])
	}

	override func onDestroy() { NotificationCenter.default.removeObserver(self) }
}
