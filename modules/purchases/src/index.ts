import { normalizePurchasesError } from "@revenuecat/purchases-typescript-internal";
import { device } from "sveltynx/device";
import { NativeError, nativeModule } from "sveltynx/module";
import Purchases, { type Bridge, useBridge } from "./purchases.js";

export * from "./types.js";
export default Purchases;

const purchases = nativeModule("Purchases");

/** What the module's async functions answer: a value, or RevenueCat's error. */
type Answer<Value> =
	{ value: Value } | { error: { code: number; message: string } & Record<string, unknown> };

/** RevenueCat's error, with the fields of react-native-purchases' `PurchasesError`. */
export function purchasesError(
	info: { code: number | string; message: string } & Record<string, unknown>,
): Error {
	const error = new NativeError(String(info.code), info.message) as NativeError & {
		userInfo: unknown;
	};
	error.userInfo = info;
	return normalizePurchasesError(error) as Error;
}

const bridge: Bridge = {
	platform: device.platform === "ios" ? "ios" : "android",
	get isAvailable() {
		return purchases.isAvailable;
	},
	configure: (options) => purchases.call("configure", options as never),
	isConfigured: () => purchases.call<boolean>("isConfigured"),
	run: (method, ...args) => purchases.call(method, ...(args as never[])),
	async ask<Value>(method: string, ...args: unknown[]) {
		const answer = await purchases.callAsync<Answer<Value>>(method, ...(args as never[]));
		if ("error" in answer) throw purchasesError(answer.error);
		return answer.value;
	},
	on: ((event: string, listener: (data: never) => void) =>
		purchases.on(event, listener)) as Bridge["on"],
};
useBridge(bridge);
