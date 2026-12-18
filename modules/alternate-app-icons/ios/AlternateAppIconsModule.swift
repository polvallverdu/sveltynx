import Sveltynx
import UIKit

/// The asset catalog has each icon as `AppIcon-<name>`, which `sveltynx ios` makes.
private let prefix = "AppIcon-"

/// expo-alternate-app-icons.
final class AlternateAppIconsModule: NativeModule {
	override func define() {
		function("supportsAlternateIcons") { _ in UIApplication.shared.supportsAlternateIcons }
		function("getAppIconName") { _ in
			UIApplication.shared.alternateIconName.map { $0.hasPrefix(prefix) ? String($0.dropFirst(prefix.count)) : $0 }
		}
		asyncFunction("setAlternateAppIcon") { args in
			let name = try args.stringOrNil(0)
			try await Self.set(name.map { prefix + $0 })
			return name
		}
	}

	@MainActor private static func set(_ name: String?) async throws {
		guard UIApplication.shared.supportsAlternateIcons else {
			throw ModuleError("ERR_UNAVAILABLE", "This device cannot change the app's icon")
		}
		if let name {
			let icons = Bundle.main.object(forInfoDictionaryKey: "CFBundleIcons") as? [String: Any]
			let alternates = icons?["CFBundleAlternateIcons"] as? [String: Any]
			// An invalid name can consume the system's icon alert token.
			guard alternates?[name] != nil else {
				throw ModuleError("ERR_SET_ICON", "The icon could not be changed: no icon named \(name)")
			}
		}
		if UIApplication.shared.alternateIconName == name { return }
		do {
			try await UIApplication.shared.setAlternateIconName(name)
		} catch {
			throw ModuleError("ERR_SET_ICON", "The icon could not be changed: \(error.localizedDescription)")
		}
	}
}
