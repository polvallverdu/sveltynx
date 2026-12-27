package dev.sveltynx.purchasesui

import dev.sveltynx.Module
import dev.sveltynx.ModuleError

/** For Meta Quest, which has no Google Play billing, so RevenueCat's paywalls cannot sell there. */
class PurchasesUIModule : Module() {
	override val unavailable = ModuleError(
		"ERR_PURCHASES_UNAVAILABLE",
		"Meta Quest has no Google Play billing, so the app cannot show RevenueCat's paywalls there",
	)
}
