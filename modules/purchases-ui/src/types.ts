import type { PurchasesOffering } from "@revenuecat/purchases-typescript-internal";

export { PAYWALL_RESULT } from "@revenuecat/purchases-typescript-internal";

export type CustomVariableValue =
	| { readonly type: "string"; readonly value: string }
	| { readonly type: "number"; readonly value: number }
	| { readonly type: "boolean"; readonly value: boolean };

/** Values for the `{{ custom.name }}` texts of a paywall. */
export const CustomVariableValue = {
	string: (value: string): CustomVariableValue => ({ type: "string", value }),
	number: (value: number): CustomVariableValue => ({ type: "number", value }),
	boolean: (value: boolean): CustomVariableValue => ({ type: "boolean", value }),
} as const;

export type CustomVariables = { [key: string]: CustomVariableValue };

export interface PresentPaywallParams {
	/** Whether the paywall has a button to close it. `true` by default. Not on the web. */
	displayCloseButton?: boolean;
	/** The offering whose paywall to show. Without it, the current one of the dashboard. */
	offering?: PurchasesOffering;
	customVariables?: CustomVariables;
}

export type PresentPaywallIfNeededParams = PresentPaywallParams & {
	/** The paywall shows only if this entitlement is not active. */
	requiredEntitlementIdentifier: string;
};
