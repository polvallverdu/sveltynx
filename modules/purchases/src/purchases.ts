import {
	BILLING_FEATURE,
	BILLING_PLAN_TYPE,
	type CustomerInfo,
	type CustomerInfoUpdateListener,
	DEVICE_IDENTIFIER_COLLECTION_MODE,
	ENTITLEMENT_VERIFICATION_MODE,
	type GoogleProductChangeInfo,
	IN_APP_MESSAGE_TYPE,
	INTRO_ELIGIBILITY_STATUS,
	type IntroEligibility,
	LOG_LEVEL,
	type LogHandler,
	type LogInResult,
	type MakePurchaseResult,
	PACKAGE_TYPE,
	PRODUCT_CATEGORY,
	PRORATION_MODE,
	PURCHASE_TYPE,
	PURCHASES_ARE_COMPLETED_BY_TYPE,
	PURCHASES_ERROR_CODE,
	type PurchasesAreCompletedBy,
	type PurchasesAreCompletedByMyApp,
	type PurchasesConfiguration,
	type PurchasesEntitlementInfo,
	type PurchasesOffering,
	type PurchasesOfferings,
	type PurchasesPackage,
	type PurchasesStoreProduct,
	type PurchasesVirtualCurrencies,
	REFUND_REQUEST_STATUS,
	STORE_REPLACEMENT_MODE,
	STOREKIT_VERSION,
	type Storefront,
	type StoreProductChangeInfo,
	type SubscriptionOption,
	UninitializedPurchasesError,
	UnsupportedPlatformError,
	type UpgradeInfo,
	VERIFICATION_RESULT,
} from "@revenuecat/purchases-typescript-internal";

export interface SyncPurchasesResult {
	customerInfo: CustomerInfo;
}

/** What the platform does: the Kotlin and Swift module on the phone, purchases-js on the web. */
export interface Bridge {
	readonly platform: "android" | "ios" | "web";
	readonly isAvailable: boolean;
	configure(options: Record<string, unknown>): void;
	isConfigured(): boolean;
	/** A short call that answers at once, or with a promise on the web while purchases-js loads. */
	run<Value = unknown>(method: string, ...args: unknown[]): Value;
	/** A call that waits for the store or RevenueCat. Fails with a `PurchasesError`. */
	ask<Value = unknown>(method: string, ...args: unknown[]): Promise<Value>;
	on(event: "customerInfo", listener: (info: CustomerInfo) => void): void;
	on(
		event: "log",
		listener: (log: { logLevel: LOG_LEVEL; message: string }) => void,
	): {
		remove(): void;
	};
}

let bridge: Bridge;
let customerInfoListeners: CustomerInfoUpdateListener[] = [];
let logHandler: LogHandler | undefined;
let logs: { remove(): void } | undefined;
let listening = false;

/** Sets what `Purchases` calls. Only `index.ts` and `web.ts` do. */
export function useBridge(platformBridge: Bridge): void {
	logs?.remove();
	logs = undefined;
	listening = false;
	bridge = platformBridge;
	if (logHandler) Purchases.setLogHandler(logHandler);
}

function available(): Bridge {
	if (bridge.isAvailable) return bridge;
	throw new Error(
		'[RevenueCat] The installed app does not have the native module Purchases. Build it again with "sveltynx android" or "sveltynx ios"',
	);
}

async function throwIfNotConfigured(): Promise<void> {
	if (!available().isConfigured()) throw new UninitializedPurchasesError();
}

const defaultLogHandler: LogHandler = (level, message) => {
	const text = `[RevenueCat] ${message}`;
	if (level === LOG_LEVEL.DEBUG || level === LOG_LEVEL.VERBOSE) console.debug(text);
	else if (level === LOG_LEVEL.INFO) console.info(text);
	else if (level === LOG_LEVEL.WARN) console.warn(text);
	else if (level === LOG_LEVEL.ERROR) console.error(text);
	else console.log(text);
};

/**
 * RevenueCat's SDK: subscriptions and purchases in Google Play, the App Store, and Web Billing on
 * the website. The same class as `react-native-purchases`.
 *
 * ```ts
 * Purchases.configure({ apiKey });
 * const offerings = await Purchases.getOfferings();
 * ```
 */
// biome-ignore lint/complexity/noStaticOnlyClass: the same shape as react-native-purchases
export default class Purchases {
	public static PURCHASE_TYPE = PURCHASE_TYPE;
	public static PRODUCT_CATEGORY = PRODUCT_CATEGORY;
	public static BILLING_FEATURE = BILLING_FEATURE;
	public static REFUND_REQUEST_STATUS = REFUND_REQUEST_STATUS;
	public static PRORATION_MODE = PRORATION_MODE;
	public static STORE_REPLACEMENT_MODE = STORE_REPLACEMENT_MODE;
	public static PACKAGE_TYPE = PACKAGE_TYPE;
	public static BILLING_PLAN_TYPE = BILLING_PLAN_TYPE;
	public static INTRO_ELIGIBILITY_STATUS = INTRO_ELIGIBILITY_STATUS;
	public static PURCHASES_ERROR_CODE = PURCHASES_ERROR_CODE;
	public static LOG_LEVEL = LOG_LEVEL;
	public static IN_APP_MESSAGE_TYPE = IN_APP_MESSAGE_TYPE;
	public static ENTITLEMENT_VERIFICATION_MODE = ENTITLEMENT_VERIFICATION_MODE;
	public static DEVICE_IDENTIFIER_COLLECTION_MODE = DEVICE_IDENTIFIER_COLLECTION_MODE;
	public static VERIFICATION_RESULT = VERIFICATION_RESULT;
	public static STOREKIT_VERSION = STOREKIT_VERSION;
	public static PURCHASES_ARE_COMPLETED_BY_TYPE = PURCHASES_ARE_COMPLETED_BY_TYPE;
	public static UninitializedPurchasesError = UninitializedPurchasesError;
	public static UnsupportedPlatformError = UnsupportedPlatformError;

	/**
	 * Sets up the SDK, once, before anything else. Take the key from `$app/env/public`, never from
	 * the code: the Google Play key on Android, the App Store key on iOS, the Web Billing key on the
	 * web, or a Test Store key (`test_`) while developing.
	 */
	public static configure(configuration: PurchasesConfiguration): void {
		const {
			apiKey,
			appUserID,
			purchasesAreCompletedBy = PURCHASES_ARE_COMPLETED_BY_TYPE.REVENUECAT,
			userDefaultsSuiteName,
			storeKitVersion = STOREKIT_VERSION.DEFAULT,
			useAmazon = false,
			shouldShowInAppMessagesAutomatically = true,
			entitlementVerificationMode,
			pendingTransactionsForPrepaidPlansEnabled = false,
			diagnosticsEnabled = false,
			automaticDeviceIdentifierCollectionEnabled,
			deviceIdentifierCollectionMode,
			preferredUILocaleOverride,
			dangerousSettings,
		} = configuration;
		const platform = available();
		if (!logHandler) Purchases.setLogHandler(defaultLogHandler);
		if (apiKey === undefined || typeof apiKey !== "string") {
			throw new Error(
				'Invalid API key. It must be called with an Object: configure({apiKey: "key"})',
			);
		}
		if (appUserID != null && typeof appUserID !== "string") {
			throw new Error("appUserID needs to be a string");
		}
		if (useAmazon) {
			throw new Error("[RevenueCat] The Amazon Appstore is not supported by @sveltynx/purchases");
		}
		let completedBy: string = PURCHASES_ARE_COMPLETED_BY_TYPE.REVENUECAT;
		let storeKit: string = storeKitVersion;
		if (isCompletedByMyApp(purchasesAreCompletedBy)) {
			completedBy = PURCHASES_ARE_COMPLETED_BY_TYPE.MY_APP;
			storeKit = purchasesAreCompletedBy.storeKitVersion;
		}
		if (dangerousSettings?.forceAllowTestStoreInReleaseBuilds) {
			console.warn(
				"Warning: dangerousSettings.forceAllowTestStoreInReleaseBuilds is enabled, so release builds configured with a Test Store API key will not crash. Never upload a build with this setting to the stores.",
			);
		}
		platform.configure({
			apiKey,
			appUserID: appUserID ?? null,
			purchasesAreCompletedBy: completedBy,
			userDefaultsSuiteName: userDefaultsSuiteName ?? null,
			storeKitVersion: storeKit,
			shouldShowInAppMessagesAutomatically,
			entitlementVerificationMode: entitlementVerificationMode ?? null,
			pendingTransactionsForPrepaidPlansEnabled,
			diagnosticsEnabled,
			automaticDeviceIdentifierCollectionEnabled:
				automaticDeviceIdentifierCollectionEnabled ?? null,
			deviceIdentifierCollectionMode: deviceIdentifierCollectionMode ?? null,
			preferredUILocaleOverride: preferredUILocaleOverride ?? null,
			forceAllowTestStoreInReleaseBuilds:
				dangerousSettings?.forceAllowTestStoreInReleaseBuilds === true,
		});
		if (!listening) {
			listening = true;
			platform.on("customerInfo", (info) => {
				for (const listener of [...customerInfoListeners]) listener(info);
			});
		}
	}

	/** Deprecated in RevenueCat: set it in the dashboard. */
	public static async setAllowSharingStoreAccount(allowSharing: boolean): Promise<void> {
		await throwIfNotConfigured();
		bridge.run("setAllowSharingStoreAccount", allowSharing);
	}

	/** iOS only: StoreKit's sandbox asks a parent to approve the purchase. */
	public static async setSimulatesAskToBuyInSandbox(simulates: boolean): Promise<void> {
		if (bridge.platform === "ios") available().run("setSimulatesAskToBuyInSandbox", simulates);
	}

	/** Called with the newest `CustomerInfo`, also when a purchase happens outside the app. */
	public static addCustomerInfoUpdateListener(listener: CustomerInfoUpdateListener): void {
		if (typeof listener !== "function") {
			throw new Error("addCustomerInfoUpdateListener needs a function");
		}
		customerInfoListeners.push(listener);
	}

	public static removeCustomerInfoUpdateListener(
		listenerToRemove: CustomerInfoUpdateListener,
	): boolean {
		if (!customerInfoListeners.includes(listenerToRemove)) return false;
		customerInfoListeners = customerInfoListeners.filter(
			(listener) => listener !== listenerToRemove,
		);
		return true;
	}

	/** The offerings of the RevenueCat dashboard, with the store's prices. */
	public static async getOfferings(): Promise<PurchasesOfferings> {
		await throwIfNotConfigured();
		return bridge.ask("getOfferings");
	}

	public static async getCurrentOfferingForPlacement(
		placementIdentifier: string,
	): Promise<PurchasesOffering | null> {
		await throwIfNotConfigured();
		return (
			(await bridge.ask<PurchasesOffering | null>(
				"getCurrentOfferingForPlacement",
				placementIdentifier,
			)) ?? null
		);
	}

	public static async syncAttributesAndOfferingsIfNeeded(): Promise<PurchasesOfferings> {
		await throwIfNotConfigured();
		return bridge.ask("syncAttributesAndOfferingsIfNeeded");
	}

	/** Products by their store id, for those not in an offering. */
	public static async getProducts(
		productIdentifiers: string[],
		type: PURCHASE_TYPE | PRODUCT_CATEGORY = PRODUCT_CATEGORY.SUBSCRIPTION,
	): Promise<PurchasesStoreProduct[]> {
		await throwIfNotConfigured();
		return bridge.ask("getProducts", productIdentifiers, type);
	}

	/** @deprecated Use `purchaseStoreProduct`. */
	public static async purchaseProduct(
		productIdentifier: string,
		upgradeInfo?: UpgradeInfo | null,
		type: PURCHASE_TYPE = PURCHASE_TYPE.SUBS,
	): Promise<MakePurchaseResult> {
		await throwIfNotConfigured();
		return bridge.ask("purchaseProduct", productIdentifier, type, change(upgradeInfo), null);
	}

	public static async purchaseStoreProduct(
		product: PurchasesStoreProduct,
		productChangeInfo?: GoogleProductChangeInfo | StoreProductChangeInfo | null,
		googleIsPersonalizedPrice?: boolean | null,
	): Promise<MakePurchaseResult> {
		await throwIfNotConfigured();
		return bridge.ask("purchaseProduct", product.identifier, product.productCategory, {
			...change(productChangeInfo),
			isPersonalizedPrice: googleIsPersonalizedPrice ?? null,
			presentedOfferingContext: product.presentedOfferingContext ?? null,
		});
	}

	/** Buys a package of an offering. Fails with `userCancelled` when the user closes the store. */
	public static async purchasePackage(
		aPackage: PurchasesPackage,
		upgradeInfo?: UpgradeInfo | null,
		productChangeInfo?: GoogleProductChangeInfo | StoreProductChangeInfo | null,
		googleIsPersonalizedPrice?: boolean | null,
	): Promise<MakePurchaseResult> {
		await throwIfNotConfigured();
		return bridge.ask("purchasePackage", aPackage.identifier, aPackage.presentedOfferingContext, {
			...change(productChangeInfo || upgradeInfo),
			isPersonalizedPrice: googleIsPersonalizedPrice ?? null,
		});
	}

	/** Google Play only: buys one base plan or offer of a subscription. */
	public static async purchaseSubscriptionOption(
		subscriptionOption: SubscriptionOption,
		productChangeInfo?: GoogleProductChangeInfo | StoreProductChangeInfo | null,
		googleIsPersonalizedPrice?: boolean,
	): Promise<MakePurchaseResult> {
		await throwIfNotConfigured();
		if (bridge.platform !== "android") throw new UnsupportedPlatformError();
		return bridge.ask(
			"purchaseSubscriptionOption",
			subscriptionOption.productId,
			subscriptionOption.id,
			{
				...change(productChangeInfo),
				isPersonalizedPrice: googleIsPersonalizedPrice ?? null,
				presentedOfferingContext: subscriptionOption.presentedOfferingContext ?? null,
			},
		);
	}

	/** Gives the user back what they bought, for example on a new phone. It can ask them to sign in. */
	public static async restorePurchases(): Promise<CustomerInfo> {
		await throwIfNotConfigured();
		return bridge.ask("restorePurchases");
	}

	public static async getAppUserID(): Promise<string> {
		await throwIfNotConfigured();
		return await bridge.run<string | Promise<string>>("getAppUserID");
	}

	public static async getStorefront(): Promise<Storefront | null> {
		await throwIfNotConfigured();
		return (await bridge.ask<Storefront | null>("getStorefront")) ?? null;
	}

	/** Uses your own id for the user, such as the one of your server. */
	public static async logIn(appUserID: string): Promise<LogInResult> {
		await throwIfNotConfigured();
		if (typeof appUserID !== "string") throw new Error("appUserID needs to be a string");
		return bridge.ask("logIn", appUserID);
	}

	/** Goes back to an anonymous user. */
	public static async logOut(): Promise<CustomerInfo> {
		await throwIfNotConfigured();
		return bridge.ask("logOut");
	}

	/** @deprecated Use `setLogLevel`. */
	public static async setDebugLogsEnabled(enabled: boolean): Promise<void> {
		available().run("setLogLevel", enabled ? LOG_LEVEL.DEBUG : LOG_LEVEL.INFO);
	}

	public static async setLogLevel(level: LOG_LEVEL): Promise<void> {
		available().run("setLogLevel", level);
	}

	/** Gets the SDK's logs. Without one they go to the console. */
	public static setLogHandler(handler: LogHandler): void {
		logHandler = handler;
		if (!logs && bridge.isAvailable) {
			logs = bridge.on("log", ({ logLevel, message }) => logHandler?.(logLevel, message));
		}
	}

	/** Who the user is, what they bought and which entitlements are active. */
	public static async getCustomerInfo(): Promise<CustomerInfo> {
		await throwIfNotConfigured();
		return bridge.ask("getCustomerInfo");
	}

	/** Sends RevenueCat the store's purchases without asking the user to sign in. */
	public static async syncPurchases(): Promise<void> {
		await throwIfNotConfigured();
		bridge.run("syncPurchases");
	}

	public static async syncPurchasesForResult(): Promise<SyncPurchasesResult> {
		await throwIfNotConfigured();
		return { customerInfo: await bridge.ask<CustomerInfo>("syncPurchases") };
	}

	/** iOS only: lets RevenueCat read where the install came from, with Apple Search Ads. */
	public static async enableAdServicesAttributionTokenCollection(): Promise<void> {
		if (bridge.platform !== "ios") return;
		await throwIfNotConfigured();
		bridge.run("enableAdServicesAttributionTokenCollection");
	}

	public static async isAnonymous(): Promise<boolean> {
		await throwIfNotConfigured();
		return await bridge.run<boolean | Promise<boolean>>("isAnonymous");
	}

	/** Whether the user could get a free trial. Google Play cannot tell, so Android says `UNKNOWN`. */
	public static async checkTrialOrIntroductoryPriceEligibility(
		productIdentifiers: string[],
	): Promise<{ [productId: string]: IntroEligibility }> {
		await throwIfNotConfigured();
		return bridge.ask("checkTrialOrIntroductoryPriceEligibility", productIdentifiers);
	}

	public static async invalidateCustomerInfoCache(): Promise<void> {
		await throwIfNotConfigured();
		bridge.run("invalidateCustomerInfoCache");
	}

	/** iOS only: Apple's sheet to type an offer code. */
	public static async presentCodeRedemptionSheet(): Promise<void> {
		if (bridge.platform !== "ios") return;
		await throwIfNotConfigured();
		bridge.run("presentCodeRedemptionSheet");
	}

	/** Attributes of the user that RevenueCat keeps, such as `$email`. `null` removes one. */
	public static async setAttributes(attributes: { [key: string]: string | null }): Promise<void> {
		await throwIfNotConfigured();
		bridge.run("setAttributes", attributes);
	}

	public static async setEmail(email: string | null): Promise<void> {
		await attribute("email", email);
	}

	public static async setPhoneNumber(phoneNumber: string | null): Promise<void> {
		await attribute("phoneNumber", phoneNumber);
	}

	public static async setDisplayName(displayName: string | null): Promise<void> {
		await attribute("displayName", displayName);
	}

	/** The token of `@sveltynx/notifications`, for RevenueCat's own messages. */
	public static async setPushToken(pushToken: string | null): Promise<void> {
		await attribute("pushToken", pushToken);
	}

	/** Sends RevenueCat's requests through your own server. Call it before `configure`. */
	public static async setProxyURL(url: string): Promise<void> {
		available().run("setProxyURL", url);
	}

	public static async collectDeviceIdentifiers(): Promise<void> {
		await throwIfNotConfigured();
		bridge.run("collectDeviceIdentifiers");
	}

	public static async setAdjustID(adjustID: string | null): Promise<void> {
		await attribute("adjustID", adjustID);
	}

	public static async setAppsflyerID(appsflyerID: string | null): Promise<void> {
		await attribute("appsflyerID", appsflyerID);
	}

	public static async setFBAnonymousID(fbAnonymousID: string | null): Promise<void> {
		await attribute("fbAnonymousID", fbAnonymousID);
	}

	public static async setMparticleID(mparticleID: string | null): Promise<void> {
		await attribute("mparticleID", mparticleID);
	}

	public static async setCleverTapID(cleverTapID: string | null): Promise<void> {
		await attribute("cleverTapID", cleverTapID);
	}

	public static async setMixpanelDistinctID(mixpanelDistinctID: string | null): Promise<void> {
		await attribute("mixpanelDistinctID", mixpanelDistinctID);
	}

	public static async setFirebaseAppInstanceID(
		firebaseAppInstanceID: string | null,
	): Promise<void> {
		await attribute("firebaseAppInstanceID", firebaseAppInstanceID);
	}

	public static async setTenjinAnalyticsInstallationID(id: string | null): Promise<void> {
		await attribute("tenjinAnalyticsInstallationID", id);
	}

	public static async setKochavaDeviceID(kochavaDeviceID: string | null): Promise<void> {
		await attribute("kochavaDeviceID", kochavaDeviceID);
	}

	public static async setSingularDeviceID(singularDeviceID: string | null): Promise<void> {
		await attribute("singularDeviceID", singularDeviceID);
	}

	public static async setOnesignalID(onesignalID: string | null): Promise<void> {
		await attribute("onesignalID", onesignalID);
	}

	public static async setOnesignalUserID(onesignalUserID: string | null): Promise<void> {
		await attribute("onesignalUserID", onesignalUserID);
	}

	public static async setAirshipChannelID(airshipChannelID: string | null): Promise<void> {
		await attribute("airshipChannelID", airshipChannelID);
	}

	public static async setMediaSource(mediaSource: string | null): Promise<void> {
		await attribute("mediaSource", mediaSource);
	}

	public static async setCampaign(campaign: string | null): Promise<void> {
		await attribute("campaign", campaign);
	}

	public static async setAdGroup(adGroup: string | null): Promise<void> {
		await attribute("adGroup", adGroup);
	}

	public static async setAd(ad: string | null): Promise<void> {
		await attribute("ad", ad);
	}

	public static async setKeyword(keyword: string | null): Promise<void> {
		await attribute("keyword", keyword);
	}

	public static async setCreative(creative: string | null): Promise<void> {
		await attribute("creative", creative);
	}

	/** The language of RevenueCat's paywalls, instead of the phone's. `null` goes back to it. */
	public static async overridePreferredLocale(locale: string | null): Promise<void> {
		await throwIfNotConfigured();
		bridge.run("overridePreferredLocale", locale);
	}

	/** Whether the user may pay, and on Android whether Google Play has the given features. */
	public static canMakePayments(features: BILLING_FEATURE[] = []): Promise<boolean> {
		if (!bridge.isAvailable) return Promise.resolve(false);
		return bridge.ask("canMakePayments", features);
	}

	/** iOS only: Apple's sheet to ask for a refund. */
	public static async beginRefundRequestForActiveEntitlement(): Promise<REFUND_REQUEST_STATUS> {
		return refund("activeEntitlement", null);
	}

	public static async beginRefundRequestForEntitlement(
		entitlementInfo: PurchasesEntitlementInfo,
	): Promise<REFUND_REQUEST_STATUS> {
		return refund("entitlement", entitlementInfo.identifier);
	}

	public static async beginRefundRequestForProduct(
		storeProduct: PurchasesStoreProduct,
	): Promise<REFUND_REQUEST_STATUS> {
		return refund("product", storeProduct.identifier);
	}

	/** iOS only: Apple's screen of the user's subscriptions. On Android open `managementURL`. */
	public static async showManageSubscriptions(): Promise<void> {
		await throwIfNotConfigured();
		if (bridge.platform !== "ios") throw new UnsupportedPlatformError();
		await bridge.ask("showManageSubscriptions");
	}

	/** Messages of the store, such as a card that needs a new expiry date. */
	public static async showInAppMessages(messageTypes?: IN_APP_MESSAGE_TYPE[]): Promise<void> {
		await throwIfNotConfigured();
		await bridge.ask("showInAppMessages", messageTypes ?? null);
	}

	/** Coins and other currencies of RevenueCat that the user has. */
	public static async getVirtualCurrencies(): Promise<PurchasesVirtualCurrencies> {
		await throwIfNotConfigured();
		return bridge.ask("getVirtualCurrencies");
	}

	public static async invalidateVirtualCurrenciesCache(): Promise<void> {
		await throwIfNotConfigured();
		bridge.run("invalidateVirtualCurrenciesCache");
	}

	public static async getCachedVirtualCurrencies(): Promise<PurchasesVirtualCurrencies | null> {
		await throwIfNotConfigured();
		return (
			(await bridge.run<PurchasesVirtualCurrencies | null>("getCachedVirtualCurrencies")) ?? null
		);
	}

	public static isConfigured(): Promise<boolean> {
		if (!bridge.isAvailable) {
			console.warn("[RevenueCat] isConfigured() returning false: Native module not available");
			return Promise.resolve(false);
		}
		return Promise.resolve(bridge.isConfigured());
	}
}

function isCompletedByMyApp(value: PurchasesAreCompletedBy): value is PurchasesAreCompletedByMyApp {
	return (
		typeof value === "object" &&
		value !== null &&
		(value as PurchasesAreCompletedByMyApp).type === PURCHASES_ARE_COMPLETED_BY_TYPE.MY_APP
	);
}

/** What a purchase replaces: an old product of the user. */
function change(
	info: UpgradeInfo | GoogleProductChangeInfo | StoreProductChangeInfo | null | undefined,
) {
	if (!info) return {};
	const product = info as Partial<UpgradeInfo & GoogleProductChangeInfo & StoreProductChangeInfo>;
	return {
		oldProductIdentifier: product.oldProductIdentifier ?? product.oldSKU ?? null,
		replacementMode: product.replacementMode ?? null,
		prorationMode: product.prorationMode ?? null,
	};
}

async function attribute(name: string, value: string | null): Promise<void> {
	await throwIfNotConfigured();
	bridge.run("setAttribute", name, value);
}

async function refund(kind: string, identifier: string | null): Promise<REFUND_REQUEST_STATUS> {
	await throwIfNotConfigured();
	if (bridge.platform !== "ios") throw new UnsupportedPlatformError();
	const status = await bridge.ask<number>("beginRefundRequest", kind, identifier);
	if (status === 0) return REFUND_REQUEST_STATUS.SUCCESS;
	if (status === 1) return REFUND_REQUEST_STATUS.USER_CANCELLED;
	return REFUND_REQUEST_STATUS.ERROR;
}
