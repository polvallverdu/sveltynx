#if DEBUG
import Foundation

final class DevMenuModule: NativeModule {
	override func define() {
		asyncFunction("openMenu") { [weak self] _ in
			await MainActor.run { [weak self] in self?.rootController?.devClient?.showMenu() }
			return nil
		}
		asyncFunction("closeMenu") { [weak self] _ in
			await MainActor.run { [weak self] in self?.rootController?.devClient?.closeMenu() }
			return nil
		}
		asyncFunction("addDevMenuCallbacks") { [weak self] args in
			let list = try args.list(0)
			let items = try (0..<list.count).map { index in
				let item = try list.options(index)
				let name = try item.string("name")
				return DevClient.Item(name: name, collapses: try item.boolOrNil("shouldCollapse") ?? false) { [weak self] in
					self?.emit("registeredCallbackFired", name)
				}
			}
			await MainActor.run { [weak self] in self?.rootController?.devClient?.items = items }
			return nil
		}
	}

	override func onDestroy() { rootController?.devClient?.items = [] }
}
#endif
