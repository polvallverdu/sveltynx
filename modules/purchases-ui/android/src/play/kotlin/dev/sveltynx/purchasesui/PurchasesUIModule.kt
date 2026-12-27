package dev.sveltynx.purchasesui

import com.revenuecat.purchases.PresentedOfferingContext
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.hybridcommon.ui.PaywallResultListener
import com.revenuecat.purchases.hybridcommon.ui.PaywallSource
import com.revenuecat.purchases.hybridcommon.ui.PresentPaywallOptions
import com.revenuecat.purchases.hybridcommon.ui.presentPaywallFromFragment
import com.revenuecat.purchases.ui.revenuecatui.customercenter.ShowCustomerCenter
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** RevenueCat's paywalls and Customer Center, through purchases-hybrid-common-ui. */
class PurchasesUIModule : Module() {
	init {
		asyncFunction("presentPaywall", Dispatchers.Main) { args ->
			configured()
			val options = args.options(0)
			val offering = options.stringOrNull("offeringIdentifier")
			val source = offering?.let {
				PaywallSource.OfferingIdentifierWithPresentedOfferingContext(
					it,
					presentedOfferingContext = context(it, options["presentedOfferingContext"] as? Options),
				)
			} ?: PaywallSource.DefaultOffering
			val variables = (options["customVariables"] as? Options)?.let { values ->
				values.keys.mapNotNull { key -> values[key]?.let { key to it } }.toMap()
			}
			suspendCancellableCoroutine { answer ->
				presentPaywallFromFragment(
					activity,
					PresentPaywallOptions(
						paywallResultListener = object : PaywallResultListener {
							override fun onPaywallResult(paywallResult: String) {
								if (answer.isActive) answer.resume(paywallResult)
							}
						},
						paywallSource = source,
						requiredEntitlementIdentifier = options.stringOrNull("requiredEntitlementIdentifier"),
						shouldDisplayDismissButton = options.booleanOrNull("displayCloseButton"),
						customVariables = variables?.takeIf { it.isNotEmpty() },
					),
				)
			}
		}

		asyncFunction("presentCustomerCenter") {
			configured()
			launch(ShowCustomerCenter(), Unit)
			null
		}
	}

	private fun configured() {
		if (!Purchases.isConfigured) {
			throw ModuleError("ERR_NOT_CONFIGURED", "Call Purchases.configure({ apiKey }) first")
		}
	}
}

/** Where the offering was shown, which RevenueCat's charts use. */
private fun context(offering: String, options: Options?): PresentedOfferingContext {
	val targeting = options?.get("targetingContext") as? Options
	val revision = targeting?.intOrNull("revision")
	val rule = targeting?.stringOrNull("ruleId")
	return PresentedOfferingContext(
		offering,
		options?.stringOrNull("placementIdentifier"),
		if (revision != null && rule != null) PresentedOfferingContext.TargetingContext(revision, rule) else null,
	)
}
