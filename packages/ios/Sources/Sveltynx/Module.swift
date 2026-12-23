import Lynx
import UIKit

/// What JavaScript may ask the phone. Its other side is `shell.ts` in the `sveltynx` package.
@objc(SveltynxModule)
final class SveltynxModule: NSObject, LynxModule {
	private weak var controller: SveltynxViewController?
	/// The calls of `openSettings` that wait until the user is back.
	private var waiting: [LynxCallbackBlock] = []

	@objc static var name: String { "Sveltynx" }

	@objc static var methodLookup: [String: String] {
		[
			"setItem": "setItem:value:",
			"removeItem": "removeItem:",
			"keepHistory": "keepHistory:",
			"setColorScheme": "setColorScheme:",
			"openUrl": "openUrl:callback:",
			"openSettings": "openSettings:",
			"hotUpdated": "hotUpdated:",
		]
	}

	@objc init(param: Any) {
		controller = param as? SveltynxViewController
		super.init()
	}

	@objc override init() { super.init() }

	@objc func setItem(_ key: String, value: String) { Storage.set(key, value) }

	@objc func removeItem(_ key: String) { Storage.remove(key) }

	/// The screens that are open, so a reload or a restart by iOS comes back to them.
	@objc func keepHistory(_ history: String) {
		DispatchQueue.main.async { [weak controller] in controller?.history = history }
	}

	/// `light`, `dark` or `system`.
	@objc func setColorScheme(_ scheme: String) {
		Storage.colorScheme = scheme
		DispatchQueue.main.async { [weak controller] in controller?.updateProps() }
	}

	/// Whether the page took the changes of `sveltynx dev`. The development app (`DevClient.swift`) asked it to.
	@objc func hotUpdated(_ done: Bool) {
		#if DEBUG
		DispatchQueue.main.async { [weak controller] in controller?.devClient?.updated(done) }
		#endif
	}

	@objc func openUrl(_ url: String, callback: @escaping LynxCallbackBlock) {
		DispatchQueue.main.async {
			guard let target = URL(string: url) else { return callback(false) }
			UIApplication.shared.open(target, options: [:]) { callback($0) }
		}
	}

	/// This app's page in the settings. It answers when the user is back, so the page can look again.
	@objc func openSettings(_ callback: @escaping LynxCallbackBlock) {
		DispatchQueue.main.async {
			guard let settings = URL(string: UIApplication.openSettingsURLString) else { return callback(false) }
			self.waiting.append(callback)
			// The settings are on their way already, and iOS refuses to open them once more.
			guard self.waiting.count == 1 else { return }
			NotificationCenter.default.addObserver(
				self, selector: #selector(self.cameBack), name: UIApplication.willEnterForegroundNotification, object: nil)
			UIApplication.shared.open(settings, options: [:]) { isOpen in
				if !isOpen { self.answer(false) }
			}
		}
	}

	@objc private func cameBack() { answer(true) }

	/// Answers every call that waits for the settings.
	private func answer(_ opened: Bool) {
		NotificationCenter.default.removeObserver(self)
		let callbacks = waiting
		waiting = []
		for callback in callbacks { callback(opened) }
	}
}
