package dev.sveltynx.purchases

import dev.sveltynx.Module
import dev.sveltynx.ModuleError

/**
 * For Meta Quest, which has no Google Play billing, and RevenueCat does not sell in Meta's store.
 * `configure` works, so that an app starts, `canMakePayments` is false, and the rest fails.
 */
class PurchasesModule : Module() {
	override val unavailable = ModuleError(
		"ERR_PURCHASES_UNAVAILABLE",
		"Meta Quest has no Google Play billing, so the app cannot sell with RevenueCat there. Check Purchases.canMakePayments() first",
	)
	private var isConfigured = false

	init {
		function("configure") { isConfigured = true; null }
		function("isConfigured") { isConfigured }
		function("setLogLevel") { null }
		asyncFunction("canMakePayments") { mapOf("value" to false) }
	}
}
