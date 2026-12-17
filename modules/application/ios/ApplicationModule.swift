import StoreKit
import Sveltynx
import UIKit

final class ApplicationModule: NativeModule {
	private static let profileURL = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision")
	private static let profile: [String: Any]? = {
		guard let profileURL, let data = try? Data(contentsOf: profileURL),
			let start = data.range(of: Data("<?xml".utf8)),
			let end = data.range(of: Data("</plist>".utf8), in: start.upperBound..<data.endIndex)
		else { return nil }
		return try? PropertyListSerialization.propertyList(
			from: data[start.lowerBound..<end.upperBound], format: nil
		) as? [String: Any]
	}()

	private static var entitlements: [String: Any]? { profile?["Entitlements"] as? [String: Any] }

	override func define() {
		function("info") { _ in
			let bundle = Bundle.main
			return [
				"applicationName": bundle.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String,
				"applicationId": bundle.bundleIdentifier,
				"nativeApplicationVersion": bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String,
				"nativeBuildVersion": bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
			]
		}
		asyncFunction("iosIdForVendor", on: { _ in .main }) { _ in UIDevice.current.identifierForVendor?.uuidString }
		asyncFunction("installationTime") { _ in
			guard let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).last,
				let date = try? documents.resourceValues(forKeys: [.creationDateKey]).creationDate
			else { throw ModuleError("ERR_APPLICATION_INSTALLATION_TIME", "Could not read the installation time") }
			return date.timeIntervalSince1970 * 1000
		}
		asyncFunction("applicationReleaseType") { _ in Self.releaseType() }
		asyncFunction("pushNotificationServiceEnvironment") { _ in Self.entitlements?["aps-environment"] as? String }
		asyncFunction("storeEnvironment") { _ in
			guard #available(iOS 16.0, *), case .verified(let transaction) = try? await AppTransaction.shared else {
				return nil
			}
			switch transaction.environment {
			case .production: return "production"
			case .sandbox: return "sandbox"
			case .xcode: return "xcode"
			default: return nil
			}
		}
	}

	private static func releaseType() -> Int {
		if profileURL == nil {
			#if targetEnvironment(simulator)
			return 1
			#else
			return 5
			#endif
		}
		guard let profile else { return 0 }
		if profile["ProvisionsAllDevices"] as? Bool == true { return 2 }
		if let devices = profile["ProvisionedDevices"] as? [String], !devices.isEmpty {
			return entitlements?["get-task-allow"] as? Bool == true ? 3 : 4
		}
		return 5
	}
}
