import { expect, test } from "bun:test";
import { PURCHASES_ERROR_CODE } from "@revenuecat/purchases-typescript-internal";
import Purchases from "../src/web.js";

test("can be imported on the server, and needs configure there too", async () => {
	expect(await Purchases.isConfigured()).toBe(false);
	expect(Purchases.getOfferings()).rejects.toThrow();
});

test("says what the web does not have", async () => {
	// On the server configure loads nothing.
	Purchases.configure({ apiKey: "rcb_a" });
	expect(await Purchases.isConfigured()).toBe(true);
	const error = await Purchases.getStorefront().catch((thrown) => thrown);
	expect(error.message).toContain("getStorefront is not supported on the web");
	expect(error.code).toBe(PURCHASES_ERROR_CODE.UNSUPPORTED_ERROR);
	expect(Purchases.setAdjustID("a")).rejects.toThrow("setAdjustID is not supported");
	expect(await Purchases.canMakePayments()).toBe(true);
	expect(await Purchases.checkTrialOrIntroductoryPriceEligibility(["pro"])).toEqual({
		pro: { status: 0, description: "Status indeterminate." },
	});
});
