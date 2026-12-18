/// <reference lib="dom" />
import {
	type CustomerInfo,
	type LOG_LEVEL,
	normalizePurchasesError,
	PURCHASES_ERROR_CODE,
} from "@revenuecat/purchases-typescript-internal";
import Purchases, { type Bridge, useBridge } from "./purchases.js";

export * from "./types.js";
export default Purchases;

type Common = typeof import("@revenuecat/purchases-js-hybrid-mappings").PurchasesCommon;

/** purchases-js is large, so it loads when the app configures the SDK, not with the page. */
let common: Promise<Common> | undefined;
let configured = false;
let testStore = false;
const load = () => {
	common ??= import("@revenuecat/purchases-js-hybrid-mappings").then(
		(module) => module.PurchasesCommon,
	);
	return common;
};

const customerInfoListeners = new Set<(info: CustomerInfo) => void>();
const logListeners = new Set<(log: { logLevel: LOG_LEVEL; message: string }) => void>();

const unsupported = (method: string) =>
	Object.assign(new Error(`[RevenueCat] ${method} is not supported on the web`), {
		code: PURCHASES_ERROR_CODE.UNSUPPORTED_ERROR,
	});

/** RevenueCat's mappings throw an error with `info`, which `normalizePurchasesError` reads. */
async function call<Value>(work: (common: Common) => Value | Promise<Value>): Promise<Value> {
	const Common = await load();
	try {
		return await work(Common);
	} catch (error) {
		throw normalizePurchasesError(error);
	}
}

/** A purchase changes what the user has, as on the phone, where the store tells. */
async function tell<Value>(result: Promise<Value>): Promise<Value> {
	const value = await result;
	const info = (value as { customerInfo?: CustomerInfo } | null)?.customerInfo;
	if (info) for (const listener of [...customerInfoListeners]) listener(info);
	return value;
}

/**
 * The Test Store has no checkout of its own on the web. As RevenueCat's SDK for React Native does
 * where there is no store, the browser asks whether the test purchase succeeds.
 */
async function testPurchase(Common: Common, identifier: string, context: Record<string, unknown>) {
	const answer = window.prompt(
		`Test purchase of "${identifier}". Type "buy" to buy, "fail" to fail, or cancel.`,
		"buy",
	);
	if (answer === null) {
		throw Object.assign(new Error("User cancelled purchase."), {
			code: PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR,
			info: { code: 1, readableErrorCode: "PurchaseCancelledError" },
		});
	}
	if (answer.trim() !== "buy") {
		throw Object.assign(new Error("Test purchase failure: no real transaction occurred"), {
			code: PURCHASES_ERROR_CODE.PRODUCT_NOT_AVAILABLE_FOR_PURCHASE_ERROR,
			info: { code: 5, readableErrorCode: "ProductNotAvailableForPurchaseError" },
		});
	}
	// @ts-expect-error The mappings keep it internal; React Native's SDK uses it the same way.
	return Common.getInstance()._purchaseSimulatedStorePackage({
		packageIdentifier: identifier,
		presentedOfferingContext: context,
	});
}

const methods: Record<string, (Common: Common, ...args: never[]) => unknown> = {
	getOfferings: (Common) => Common.getInstance().getOfferings(),
	getCurrentOfferingForPlacement: (Common, placement: string) =>
		Common.getInstance().getCurrentOfferingForPlacement(placement),
	syncAttributesAndOfferingsIfNeeded: (Common) => Common.getInstance().getOfferings(),
	getCustomerInfo: (Common) => Common.getInstance().getCustomerInfo(),
	logIn: (Common, id: string) => tell(Common.getInstance().logIn(id)),
	logOut: async (Common) => {
		const info = await Common.getInstance().logOut();
		for (const listener of [...customerInfoListeners]) listener(info as never);
		return info;
	},
	purchasePackage: (Common, identifier: string, context: Record<string, unknown>) =>
		tell(
			testStore
				? testPurchase(Common, identifier, context)
				: Common.getInstance().purchasePackage({
						packageIdentifier: identifier,
						presentedOfferingContext: context,
					}),
		),
	restorePurchases: (Common) => Common.getInstance().getCustomerInfo(),
	canMakePayments: () => true,
	getVirtualCurrencies: (Common) => Common.getInstance().getVirtualCurrencies(),
	checkTrialOrIntroductoryPriceEligibility: (_Common, ids: string[]) =>
		Object.fromEntries(ids.map((id) => [id, { status: 0, description: "Status indeterminate." }])),
};

const bridge: Bridge = {
	platform: "web",
	isAvailable: true,
	configure(options) {
		const apiKey = options.apiKey as string;
		testStore = apiKey.startsWith("test_");
		configured = true;
		if (typeof window === "undefined") return;
		load().then((Common) => {
			Common.setLogHandler((logLevel, message) => {
				for (const listener of [...logListeners])
					listener({ logLevel: logLevel as LOG_LEVEL, message });
			});
			Common.configure({
				apiKey,
				appUserId: (options.appUserID as string | null) ?? undefined,
				flavor: "sveltynx",
				flavorVersion: "0.0.0",
			});
		});
	},
	isConfigured: () => configured,
	run<Value>(method: string, ...args: unknown[]): Value {
		const instance = () => {
			if (!common) throw unsupported(method);
			return common.then((Common) => Common.getInstance());
		};
		switch (method) {
			// purchases-js may still be loading, so these answer with a promise, which Purchases awaits.
			case "getAppUserID":
				return call((Common) => Common.getInstance().getAppUserId()) as Value;
			case "isAnonymous":
				return call((Common) => Common.getInstance().isAnonymous()) as Value;
			case "getCachedVirtualCurrencies":
				return call((Common) => Common.getInstance().getCachedVirtualCurrencies()) as Value;
			case "setLogLevel":
				load().then((Common) => Common.setLogLevel(args[0] as string));
				return undefined as Value;
			case "setProxyURL":
				load().then((Common) => Common.setProxyUrl(args[0] as string));
				return undefined as Value;
			case "setAttributes":
				instance().then((purchases) =>
					purchases.setAttributes(args[0] as Record<string, string | null>),
				);
				return undefined as Value;
			case "setAttribute": {
				const [name, value] = args as [string, string | null];
				const reserved: Record<string, string> = {
					email: "$email",
					phoneNumber: "$phoneNumber",
					displayName: "$displayName",
				};
				const key = reserved[name];
				if (!key) throw unsupported(`set${name.charAt(0).toUpperCase()}${name.slice(1)}`);
				instance().then((purchases) => purchases.setAttributes({ [key]: value }));
				return undefined as Value;
			}
			case "invalidateVirtualCurrenciesCache":
				instance().then((purchases) => purchases.invalidateVirtualCurrenciesCache());
				return undefined as Value;
			default:
				throw unsupported(method);
		}
	},
	ask<Value>(method: string, ...args: unknown[]): Promise<Value> {
		const work = methods[method];
		if (!work) return Promise.reject(unsupported(method));
		return call((Common) => work(Common, ...(args as never[])) as Value);
	},
	on: ((event: string, listener: never) => {
		const listeners = event === "log" ? logListeners : customerInfoListeners;
		listeners.add(listener);
		return { remove: () => listeners.delete(listener) };
	}) as Bridge["on"],
};
useBridge(bridge);
