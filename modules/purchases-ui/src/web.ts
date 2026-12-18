/// <reference lib="dom" />
import { PAYWALL_RESULT } from "@revenuecat/purchases-typescript-internal";
import Purchases from "@sveltynx/purchases";
import type { PresentPaywallIfNeededParams, PresentPaywallParams } from "./types.js";

export * from "./types.js";

async function present(params: PresentPaywallParams & { requiredEntitlementIdentifier?: string }) {
	if (!(await Purchases.isConfigured())) throw new Purchases.UninitializedPurchasesError();
	// It waits for purchases-js, which @sveltynx/purchases loads and configures.
	await Purchases.getAppUserID();
	const { PurchasesCommon } = await import("@revenuecat/purchases-js-hybrid-mappings");
	const result = await PurchasesCommon.getInstance().presentPaywall({
		requiredEntitlementIdentifier: params.requiredEntitlementIdentifier,
		offeringIdentifier: params.offering?.identifier,
		presentedOfferingContext: params.offering?.availablePackages?.[0]
			?.presentedOfferingContext as never,
	});
	// purchases-js names a closed paywall as its own error does.
	return (result === "USER_CANCELLED" ? PAYWALL_RESULT.CANCELLED : result) as PAYWALL_RESULT;
}

/** On the web, purchases-js draws the paywall of the dashboard over the page. */
// biome-ignore lint/complexity/noStaticOnlyClass: the same shape as react-native-purchases
export default class RevenueCatUI {
	public static Defaults = { PRESENT_PAYWALL_DISPLAY_CLOSE_BUTTON: true } as const;

	public static presentPaywall(params: PresentPaywallParams = {}): Promise<PAYWALL_RESULT> {
		return present(params);
	}

	public static presentPaywallIfNeeded(
		params: PresentPaywallIfNeededParams,
	): Promise<PAYWALL_RESULT> {
		return present(params);
	}

	/** The web has no Customer Center: Web Billing's customers manage it in the link of their email. */
	public static async presentCustomerCenter(): Promise<void> {
		throw new Error("[RevenueCatUI] presentCustomerCenter is not supported on the web");
	}
}
