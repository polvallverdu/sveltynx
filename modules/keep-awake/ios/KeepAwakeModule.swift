import Sveltynx
import UIKit

final class KeepAwakeModule: NativeModule {
	private static var activePages = Set<ObjectIdentifier>()
	private var tags = Set<String>()

	override func define() {
		asyncFunction("activate", on: { _ in .main }) { [weak self] args in
			let tag = try args.string(0)
			guard let self else { return nil }
			tags.insert(tag)
			update()
			return nil
		}
		asyncFunction("deactivate", on: { _ in .main }) { [weak self] args in
			let tag = try args.string(0)
			guard let self else { return nil }
			tags.remove(tag)
			update()
			return nil
		}
	}

	private func update() {
		if tags.isEmpty {
			Self.activePages.remove(ObjectIdentifier(self))
		} else {
			Self.activePages.insert(ObjectIdentifier(self))
		}
		UIApplication.shared.isIdleTimerDisabled = !Self.activePages.isEmpty
	}

	override func onForeground() { update() }

	override func onBackground() {
		UIApplication.shared.isIdleTimerDisabled = false
	}

	override func onDestroy() {
		tags.removeAll()
		update()
	}
}
