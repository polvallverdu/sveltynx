import StoreKit
import Sveltynx
import UIKit

final class StoreReviewModule: NativeModule {
	override func define() {
		function("storeUrl") { _ in Bundle.main.object(forInfoDictionaryKey: "SveltynxAppStoreUrl") as? String }
		asyncFunction("isAvailable") { _ in
			#if targetEnvironment(simulator)
			return true
			#else
			let sandboxReceipt = Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
			let embeddedProfile = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision")
			return !sandboxReceipt || embeddedProfile != nil
			#endif
		}
		asyncFunction("requestReview") { [weak self] _ in
			try await MainActor.run {
				guard let scene = self?.controller?.viewIfLoaded?.window?.windowScene,
					scene.activationState == .foregroundActive
				else {
					throw ModuleError("ERR_MISSING_CURRENT_WINDOW_SCENE", "No active window scene can present the review prompt")
				}
				if #available(iOS 16.0, *) {
					AppStore.requestReview(in: scene)
				} else {
					SKStoreReviewController.requestReview(in: scene)
				}
				return nil as Any?
			}
		}
	}
}
