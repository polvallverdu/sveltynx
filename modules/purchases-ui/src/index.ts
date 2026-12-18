import type { PAYWALL_RESULT } from "@revenuecat/purchases-typescript-internal";
import { NativeError, nativeModule } from "sveltynx/module";
import { customVariablesMap } from "./shared.js";
import type { PresentPaywallIfNeededParams, PresentPaywallParams } from "./types.js";

export * from "./types.js";

const ui = nativeModule("PurchasesUI");

function available() {
	if (ui.isAvailable) return ui;
	throw new NativeError(
		"ERR_MODULE_MISSING",
		'The installed app does not have the native module PurchasesUI. Build it again with "sveltynx android" or "sveltynx ios"',
	);
}

function present(params: PresentPaywallParams & { requiredEntitlementIdentifier?: string }) {
	const {
		offering,
		displayCloseButton = true,
		customVariables,
		requiredEntitlementIdentifier,
	} = params;
	return available().callAsync<PAYWALL_RESULT>("presentPaywall", {
		requiredEntitlementIdentifier: requiredEntitlementIdentifier ?? null,
		offeringIdentifier: offering?.identifier ?? null,
		presentedOfferingContext: offering?.availablePackages?.[0]?.presentedOfferingContext ?? null,
		displayCloseButton,
		customVariables: customVariablesMap(customVariables),
	} as never);
}

/**
 * RevenueCat's paywalls, made in its dashboard and drawn by its native SDK. The same class as
 * `react-native-purchases-ui`. Call `Purchases.configure` first.
 */
// biome-ignore lint/complexity/noStaticOnlyClass: the same shape as react-native-purchases
export default class RevenueCatUI {
	public static Defaults = { PRESENT_PAYWALL_DISPLAY_CLOSE_BUTTON: true } as const;

	/** Shows the paywall over the app and says how it ended: `PURCHASED`, `RESTORED`, `CANCELLED` or `ERROR`. */
	public static presentPaywall(params: PresentPaywallParams = {}): Promise<PAYWALL_RESULT> {
		return present(params);
	}

	/** Shows the paywall only if the entitlement is not active. Otherwise it says `NOT_PRESENTED`. */
	public static presentPaywallIfNeeded(
		params: PresentPaywallIfNeededParams,
	): Promise<PAYWALL_RESULT> {
		return present(params);
	}

	/** RevenueCat's screen where the user manages, cancels or restores their subscription. */
	public static async presentCustomerCenter(): Promise<void> {
		await available().callAsync("presentCustomerCenter");
	}
}
