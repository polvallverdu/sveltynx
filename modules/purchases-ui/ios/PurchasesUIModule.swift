import PurchasesHybridCommon
import PurchasesHybridCommonUI
import RevenueCat
import Sveltynx
import UIKit

/// RevenueCat's paywalls and Customer Center, through purchases-hybrid-common's UI library.
final class PurchasesUIModule: NativeModule {
	/// Each one presents a paywall and calls back once it closes, so it lives until then.
	private var proxies: [PaywallProxy] = []
	private var customerCenter: CustomerCenterProxy?

	override func define() {
		asyncFunction("presentPaywall") { [weak self] args in
			let options = try plain(try args.options(0)) as? [String: Any] ?? [:]
			try configured()
			return await self?.present(options) ?? "ERROR"
		}
		asyncFunction("presentCustomerCenter") { [weak self] _ in
			try configured()
			try await self?.presentCustomerCenter()
			return nil
		}
	}

	@MainActor private func present(_ options: [String: Any]) async -> String {
		let proxy = PaywallProxy()
		proxies.append(proxy)
		defer { proxies.removeAll { $0 === proxy } }
		return await withCheckedContinuation { done in
			let finish: (String) -> Void = { done.resume(returning: $0) }
			if options[PaywallProxy.PaywallOptionsKeys.requiredEntitlementIdentifier] is String {
				proxy.presentPaywallIfNeeded(options: options, purchaseLogicBridge: nil, paywallResultHandler: finish)
			} else {
				proxy.presentPaywall(options: options, purchaseLogicBridge: nil, paywallResultHandler: finish)
			}
		}
	}

	@MainActor private func presentCustomerCenter() async throws {
		// The proxy presents from the active window, and calls back only if it finds one.
		guard controller?.viewIfLoaded?.window != nil else {
			throw ModuleError("ERR_MISSING_CURRENT_WINDOW_SCENE", "No active window can present the Customer Center")
		}
		let proxy = CustomerCenterProxy()
		customerCenter = proxy
		defer { customerCenter = nil }
		await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
			proxy.present { done.resume() }
		}
	}
}

private func configured() throws {
	guard Purchases.isConfigured else {
		throw ModuleError("ERR_NOT_CONFIGURED", "Call Purchases.configure({ apiKey }) first")
	}
}

/// What JavaScript gave, as plain dictionaries for RevenueCat, without the values it left empty.
private func plain(_ value: Any?) throws -> Any? {
	switch value {
	case let options as Options:
		var values: [String: Any] = [:]
		for key in options.keys { if let item = try plain(options[key]) { values[key] = item } }
		return values
	case let list as Args: return try (0..<list.count).compactMap { try plain(list[$0]) }
	default: return value
	}
}
