import PurchasesHybridCommon
import RevenueCat
import Sveltynx
import UIKit

/// RevenueCat's SDK, through purchases-hybrid-common: the library that its SDKs for React Native,
/// Flutter and Capacitor share. It gives the same dictionaries, so JavaScript gets what
/// react-native-purchases gives. Async functions answer `{ value }` or `{ error }`, as an error of
/// RevenueCat has more than a code and a message.
final class PurchasesModule: NativeModule {
	private let delegate = CustomerInfoDelegate()

	override func define() {
		delegate.module = self

		function("configure") { [weak self] args in
			let options = try args.options(0)
			let dangerous: DangerousSettings? = try options.boolOrNil("forceAllowTestStoreInReleaseBuilds") == true
				? DangerousSettings(autoSyncPurchases: true, forceAllowTestStoreInReleaseBuilds: true)
				: nil
			let purchases = Purchases.configure(
				apiKey: try options.string("apiKey"),
				appUserID: try options.stringOrNil("appUserID"),
				purchasesAreCompletedBy: try options.stringOrNil("purchasesAreCompletedBy"),
				userDefaultsSuiteName: try options.stringOrNil("userDefaultsSuiteName"),
				platformFlavor: "sveltynx",
				platformFlavorVersion: "0.0.0",
				storeKitVersion: try options.stringOrNil("storeKitVersion") ?? "DEFAULT",
				dangerousSettings: dangerous,
				shouldShowInAppMessagesAutomatically: try options.boolOrNil("shouldShowInAppMessagesAutomatically") ?? true,
				verificationMode: try options.stringOrNil("entitlementVerificationMode"),
				diagnosticsEnabled: try options.boolOrNil("diagnosticsEnabled") ?? false,
				automaticDeviceIdentifierCollectionEnabled: try options.numberOrNil("automaticDeviceIdentifierCollectionEnabled"),
				preferredLocale: try options.stringOrNil("preferredUILocaleOverride"),
				useExternalPurchaseCustomLinks: false,
				enableExternalPurchasesInSimulator: false,
				iamEnabled: false,
				keychainAccessGroup: nil,
				deviceIdentifierCollectionMode: try options.stringOrNil("deviceIdentifierCollectionMode"),
				adTrackingEnabled: nil
			)
			purchases.delegate = self?.delegate
			return nil
		}
		function("isConfigured") { _ in Purchases.isConfigured }
		function("setLogLevel") { args in CommonFunctionality.setLogLevel(try args.string(0)) }
		function("setProxyURL") { args in CommonFunctionality.proxyURLString = try args.stringOrNil(0) }
		function("getAppUserID") { _ in try configured().appUserID }
		function("isAnonymous") { _ in try configured().isAnonymous }
		function("invalidateCustomerInfoCache") { _ in try configured().invalidateCustomerInfoCache() }
		function("overridePreferredLocale") { args in
			try configured().overridePreferredUILocale(try args.stringOrNil(0))
		}
		function("invalidateVirtualCurrenciesCache") { _ in try configured().invalidateVirtualCurrenciesCache() }
		function("getCachedVirtualCurrencies") { _ in
			try configured()
			return CommonFunctionality.getCachedVirtualCurrencies()
		}
		function("collectDeviceIdentifiers") { _ in try configured().attribution.collectDeviceIdentifiers() }
		function("setAllowSharingStoreAccount") { args in
			try configured()
			CommonFunctionality.setAllowSharingStoreAccount(try args.bool(0))
			return nil
		}
		function("syncPurchases") { _ in
			try configured()
			CommonFunctionality.syncPurchases(completion: nil)
			return nil
		}
		function("setAttributes") { args in
			try configured()
			let attributes = try args.options(0)
			var values: [String: Any] = [:]
			for key in attributes.keys { values[key] = try attributes.stringOrNil(key) ?? NSNull() }
			CommonFunctionality.setAttributes(values)
			return nil
		}
		function("setAttribute") { args in try attribute(try args.string(0), try args.stringOrNil(1)) }
		function("setSimulatesAskToBuyInSandbox") { args in
			Purchases.simulatesAskToBuyInSandbox = try args.bool(0)
			return nil
		}
		function("enableAdServicesAttributionTokenCollection") { _ in
			try configured()
			if #available(iOS 14.3, *) { CommonFunctionality.enableAdServicesAttributionTokenCollection() }
			return nil
		}
		function("presentCodeRedemptionSheet") { _ in
			try configured()
			if #available(iOS 14.0, *) { CommonFunctionality.presentCodeRedemptionSheet() }
			return nil
		}

		asyncFunction("getOfferings") { _ in try await answer { CommonFunctionality.getOfferings(completion: $0) } }
		asyncFunction("getCurrentOfferingForPlacement") { args in
			let placement = try args.string(0)
			return try await answer { CommonFunctionality.getCurrentOffering(forPlacement: placement, completion: $0) }
		}
		asyncFunction("syncAttributesAndOfferingsIfNeeded") { _ in
			try await answer { CommonFunctionality.syncAttributesAndOfferingsIfNeeded(completion: $0) }
		}
		asyncFunction("getProducts") { args in
			let ids = try strings(args.list(0))
			try configured()
			return await withCheckedContinuation { done in
				CommonFunctionality.getProductInfo(ids) { done.resume(returning: ["value": $0]) }
			}
		}
		asyncFunction("purchaseProduct") { args in
			let id = try args.string(0)
			return try await answer {
				CommonFunctionality.purchase(product: id, signedDiscountTimestamp: nil, completion: $0)
			}
		}
		asyncFunction("purchasePackage") { args in
			let id = try args.string(0)
			let context = plain(try args.options(1)) as? [String: Any] ?? [:]
			return try await answer {
				CommonFunctionality.purchase(
					package: id, presentedOfferingContext: context, signedDiscountTimestamp: nil, completion: $0
				)
			}
		}
		asyncFunction("restorePurchases") { _ in try await answer { CommonFunctionality.restorePurchases(completion: $0) } }
		asyncFunction("getCustomerInfo") { _ in try await answer { CommonFunctionality.customerInfo(completion: $0) } }
		asyncFunction("syncPurchases") { _ in try await answer { CommonFunctionality.syncPurchases(completion: $0) } }
		asyncFunction("logIn") { args in
			let id = try args.string(0)
			return try await answer { CommonFunctionality.logIn(appUserID: id, completion: $0) }
		}
		asyncFunction("logOut") { _ in try await answer { CommonFunctionality.logOut(completion: $0) } }
		asyncFunction("getStorefront") { _ in
			try configured()
			return await withCheckedContinuation { done in
				CommonFunctionality.getStorefront { done.resume(returning: ["value": $0 as Any]) }
			}
		}
		asyncFunction("checkTrialOrIntroductoryPriceEligibility") { args in
			let ids = try strings(args.list(0))
			try configured()
			return await withCheckedContinuation { done in
				CommonFunctionality.checkTrialOrIntroductoryPriceEligibility(for: ids) {
					done.resume(returning: ["value": $0])
				}
			}
		}
		asyncFunction("canMakePayments") { _ in ["value": Purchases.canMakePayments()] }
		asyncFunction("getVirtualCurrencies") { _ in
			try await answer { CommonFunctionality.getVirtualCurrencies(completion: $0) }
		}
		asyncFunction("showManageSubscriptions") { _ in
			try configured()
			return await withCheckedContinuation { done in
				CommonFunctionality.showManageSubscriptions { error in
					done.resume(returning: error.map(failure) ?? ["value": nil as Any?])
				}
			}
		}
		asyncFunction("beginRefundRequest") { args in
			let kind = try args.string(0)
			let id = try args.stringOrNil(1)
			try configured()
			guard #available(iOS 15.0, *) else {
				throw ModuleError("ERR_UNAVAILABLE", "Refund requests need iOS 15")
			}
			return await withCheckedContinuation { done in
				// 0 is a success, 1 a user who canceled, as in react-native-purchases.
				let complete: (ErrorContainer?) -> Void = { error in
					if let error, error.info["userCancelled"] as? Bool == true {
						done.resume(returning: ["value": 1])
					} else {
						done.resume(returning: error.map(failure) ?? ["value": 0])
					}
				}
				switch (kind, id) {
				case ("entitlement", let id?): CommonFunctionality.beginRefundRequest(entitlementId: id, completion: complete)
				case ("product", let id?): CommonFunctionality.beginRefundRequest(productId: id, completion: complete)
				default: CommonFunctionality.beginRefundRequestForActiveEntitlement(completion: complete)
				}
			}
		}
		asyncFunction("showInAppMessages") { args in
			let types = try args.listOrNil(0).map { list in try (0..<list.count).map { NSNumber(value: try list.int($0)) } }
			try configured()
			guard #available(iOS 16.0, *) else { return ["value": nil as Any?] }
			await withCheckedContinuation { (done: CheckedContinuation<Void, Never>) in
				if let types {
					CommonFunctionality.showStoreMessages(forRawValues: Set(types)) { done.resume() }
				} else {
					CommonFunctionality.showStoreMessages { done.resume() }
				}
			}
			return ["value": nil as Any?]
		}
	}

	override func onObserve(_ event: String, observed: Bool) {
		guard event == "log", observed else { return }
		// The SDK writes to the console only without a handler, so this one does too.
		CommonFunctionality.setLogHander { [weak self] log in
			NSLog("[Purchases] %@", log["message"] ?? "")
			self?.emit("log", log)
		}
	}

	override func onDestroy() {
		if Purchases.isConfigured, Purchases.shared.delegate === delegate { Purchases.shared.delegate = nil }
	}
}

/// The SDK outlives a reload of the page, so each page's module becomes its delegate.
private final class CustomerInfoDelegate: NSObject, PurchasesDelegate {
	weak var module: PurchasesModule?

	func purchases(_ purchases: Purchases, receivedUpdated customerInfo: CustomerInfo) {
		module?.emit("customerInfo", CommonFunctionality.encode(customerInfo: customerInfo))
	}
}

@discardableResult
private func configured() throws -> Purchases {
	guard Purchases.isConfigured else {
		throw ModuleError("ERR_NOT_CONFIGURED", "Call Purchases.configure({ apiKey }) first")
	}
	return Purchases.shared
}

private func failure(_ error: ErrorContainer) -> [String: Any] {
	var info = error.info
	info["code"] = error.code
	info["message"] = error.message
	return ["error": info]
}

/// Waits for one of purchases-hybrid-common's completion blocks.
private func answer(
	_ start: (@escaping ([String: Any]?, ErrorContainer?) -> Void) -> Void
) async throws -> [String: Any] {
	try configured()
	return await withCheckedContinuation { done in
		start { value, error in
			if let error {
				done.resume(returning: failure(error))
			} else {
				done.resume(returning: ["value": value as Any])
			}
		}
	}
}

private func strings(_ list: Args) throws -> [String] {
	try (0..<list.count).map { try list.string($0) }
}

/// What JavaScript gave, as plain dictionaries and arrays for RevenueCat.
private func plain(_ value: Any?) -> Any? {
	switch value {
	case let options as Options:
		var values: [String: Any] = [:]
		for key in options.keys { values[key] = plain(options[key]) ?? NSNull() }
		return values
	case let list as Args: return (0..<list.count).map { plain(list[$0]) ?? NSNull() }
	default: return value
	}
}

private func attribute(_ name: String, _ value: String?) throws {
	try configured()
	switch name {
	case "email": CommonFunctionality.setEmail(value)
	case "phoneNumber": CommonFunctionality.setPhoneNumber(value)
	case "displayName": CommonFunctionality.setDisplayName(value)
	case "pushToken": CommonFunctionality.setPushToken(value)
	case "adjustID": CommonFunctionality.setAdjustID(value)
	case "appsflyerID": CommonFunctionality.setAppsflyerID(value)
	case "fbAnonymousID": CommonFunctionality.setFBAnonymousID(value)
	case "mparticleID": CommonFunctionality.setMparticleID(value)
	case "cleverTapID": CommonFunctionality.setCleverTapID(value)
	case "mixpanelDistinctID": CommonFunctionality.setMixpanelDistinctID(value)
	case "firebaseAppInstanceID": CommonFunctionality.setFirebaseAppInstanceID(value)
	case "tenjinAnalyticsInstallationID": CommonFunctionality.setTenjinAnalyticsInstallationID(value)
	case "kochavaDeviceID": CommonFunctionality.setKochavaDeviceID(value)
	case "singularDeviceID": CommonFunctionality.setSingularDeviceID(value)
	case "onesignalID": CommonFunctionality.setOnesignalID(value)
	case "onesignalUserID": CommonFunctionality.setOnesignalUserID(value)
	case "airshipChannelID": CommonFunctionality.setAirshipChannelID(value)
	case "mediaSource": CommonFunctionality.setMediaSource(value)
	case "campaign": CommonFunctionality.setCampaign(value)
	case "adGroup": CommonFunctionality.setAdGroup(value)
	case "ad": CommonFunctionality.setAd(value)
	case "keyword": CommonFunctionality.setKeyword(value)
	case "creative": CommonFunctionality.setCreative(value)
	default: throw ModuleError("ERR_INVALID_ARGUMENT", "There is no attribute \(name)")
	}
}
