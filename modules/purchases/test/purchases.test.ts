import { beforeEach, expect, test } from "bun:test";
import {
	type CustomerInfo,
	LOG_LEVEL,
	PURCHASES_ARE_COMPLETED_BY_TYPE,
	REFUND_REQUEST_STATUS,
	STOREKIT_VERSION,
	UninitializedPurchasesError,
	UnsupportedPlatformError,
} from "@revenuecat/purchases-typescript-internal";
import Purchases, { type Bridge, useBridge } from "../src/purchases.js";

/** A platform that writes down what it is asked. */
function fake(platform: Bridge["platform"] = "android") {
	const calls: unknown[][] = [];
	const listeners: Record<string, ((data: never) => void)[]> = {};
	let configured = false;
	const answers: Record<string, unknown> = {};
	const bridge: Bridge = {
		platform,
		isAvailable: true,
		configure(options) {
			calls.push(["configure", options]);
			configured = true;
		},
		isConfigured: () => configured,
		run(method, ...args) {
			calls.push([method, ...args]);
			return answers[method] as never;
		},
		async ask(method, ...args) {
			calls.push([method, ...args]);
			return answers[method] as never;
		},
		on: ((event: string, listener: (data: never) => void) => {
			listeners[event] = [...(listeners[event] ?? []), listener];
			return { remove() {} };
		}) as Bridge["on"],
	};
	useBridge(bridge);
	return {
		calls,
		listeners,
		answers,
		emit: (event: string, data: unknown) => {
			for (const listener of listeners[event] ?? []) listener(data as never);
		},
	};
}

let platform: ReturnType<typeof fake>;
beforeEach(() => {
	platform = fake();
});

test("wants configure before anything else", async () => {
	expect(Purchases.getOfferings()).rejects.toBeInstanceOf(UninitializedPurchasesError);
	expect(Purchases.getAppUserID()).rejects.toBeInstanceOf(UninitializedPurchasesError);
	expect(await Purchases.isConfigured()).toBe(false);
});

test("checks the configuration as react-native-purchases does", () => {
	expect(() => Purchases.configure({} as never)).toThrow("Invalid API key");
	expect(() => Purchases.configure({ apiKey: "goog_a", appUserID: 3 as never })).toThrow(
		"appUserID needs to be a string",
	);
	expect(() => Purchases.configure({ apiKey: "goog_a", useAmazon: true })).toThrow("Amazon");
});

test("sends the configuration with react-native-purchases' defaults", async () => {
	Purchases.configure({ apiKey: "goog_a" });
	expect(platform.calls[0]).toEqual([
		"configure",
		{
			apiKey: "goog_a",
			appUserID: null,
			purchasesAreCompletedBy: "REVENUECAT",
			userDefaultsSuiteName: null,
			storeKitVersion: "DEFAULT",
			shouldShowInAppMessagesAutomatically: true,
			entitlementVerificationMode: null,
			pendingTransactionsForPrepaidPlansEnabled: false,
			diagnosticsEnabled: false,
			automaticDeviceIdentifierCollectionEnabled: null,
			deviceIdentifierCollectionMode: null,
			preferredUILocaleOverride: null,
			forceAllowTestStoreInReleaseBuilds: false,
		},
	]);
	expect(await Purchases.isConfigured()).toBe(true);
});

test("takes the StoreKit version of an app that completes its own purchases", () => {
	Purchases.configure({
		apiKey: "appl_a",
		purchasesAreCompletedBy: {
			type: PURCHASES_ARE_COMPLETED_BY_TYPE.MY_APP,
			storeKitVersion: STOREKIT_VERSION.STOREKIT_2,
		},
	});
	const options = platform.calls[0]?.[1] as Record<string, unknown>;
	expect(options.purchasesAreCompletedBy).toBe("MY_APP");
	expect(options.storeKitVersion).toBe("STOREKIT_2");
});

test("buys a package of the offering it came from", async () => {
	Purchases.configure({ apiKey: "goog_a" });
	const context = {
		offeringIdentifier: "default",
		placementIdentifier: null,
		targetingContext: null,
	};
	await Purchases.purchasePackage(
		{ identifier: "$rc_monthly", presentedOfferingContext: context } as never,
		null,
		{
			oldProductIdentifier: "old",
			prorationMode: 2,
		} as never,
	);
	expect(platform.calls.at(-1)).toEqual([
		"purchasePackage",
		"$rc_monthly",
		context,
		{
			oldProductIdentifier: "old",
			replacementMode: null,
			prorationMode: 2,
			isPersonalizedPrice: null,
		},
	]);
});

test("tells each listener of a new CustomerInfo, until it is removed", () => {
	Purchases.configure({ apiKey: "goog_a" });
	const heard: string[] = [];
	const listener = (info: CustomerInfo) => heard.push(info.originalAppUserId);
	Purchases.addCustomerInfoUpdateListener(listener);
	platform.emit("customerInfo", { originalAppUserId: "a" });
	expect(Purchases.removeCustomerInfoUpdateListener(listener)).toBe(true);
	expect(Purchases.removeCustomerInfoUpdateListener(listener)).toBe(false);
	platform.emit("customerInfo", { originalAppUserId: "b" });
	expect(heard).toEqual(["a"]);
	expect(() => Purchases.addCustomerInfoUpdateListener("no" as never)).toThrow("needs a function");
});

test("gives the SDK's logs to the handler", () => {
	const logs: string[] = [];
	Purchases.setLogHandler((level, message) => logs.push(`${level} ${message}`));
	platform.emit("log", { logLevel: LOG_LEVEL.WARN, message: "careful" });
	expect(logs).toEqual(["WARN careful"]);
});

test("keeps what is only on one platform there", async () => {
	Purchases.configure({ apiKey: "goog_a" });
	expect(Purchases.showManageSubscriptions()).rejects.toBeInstanceOf(UnsupportedPlatformError);
	expect(Purchases.beginRefundRequestForActiveEntitlement()).rejects.toBeInstanceOf(
		UnsupportedPlatformError,
	);
	await Purchases.presentCodeRedemptionSheet();
	expect(platform.calls.some(([method]) => method === "presentCodeRedemptionSheet")).toBe(false);

	platform = fake("ios");
	Purchases.configure({ apiKey: "appl_a" });
	expect(
		Purchases.purchaseSubscriptionOption({ id: "a", productId: "b" } as never),
	).rejects.toBeInstanceOf(UnsupportedPlatformError);
	platform.answers.beginRefundRequest = 1;
	expect(await Purchases.beginRefundRequestForProduct({ identifier: "pro" } as never)).toBe(
		REFUND_REQUEST_STATUS.USER_CANCELLED,
	);
	expect(platform.calls.at(-1)).toEqual(["beginRefundRequest", "product", "pro"]);
});

test("names each attribute for the platform", async () => {
	Purchases.configure({ apiKey: "goog_a" });
	await Purchases.setEmail("a@example.com");
	await Purchases.setAdjustID(null);
	expect(platform.calls.slice(-2)).toEqual([
		["setAttribute", "email", "a@example.com"],
		["setAttribute", "adjustID", null],
	]);
});
