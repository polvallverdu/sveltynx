package dev.sveltynx.purchases

import android.util.Log
import com.revenuecat.purchases.DangerousSettings
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.Store
import com.revenuecat.purchases.common.PlatformInfo
import com.revenuecat.purchases.hybridcommon.collectDeviceIdentifiers
import com.revenuecat.purchases.hybridcommon.setAd
import com.revenuecat.purchases.hybridcommon.setAdGroup
import com.revenuecat.purchases.hybridcommon.setAdjustID
import com.revenuecat.purchases.hybridcommon.setAirshipChannelID
import com.revenuecat.purchases.hybridcommon.setAppsflyerID
import com.revenuecat.purchases.hybridcommon.setAttributes
import com.revenuecat.purchases.hybridcommon.setCampaign
import com.revenuecat.purchases.hybridcommon.setCleverTapID
import com.revenuecat.purchases.hybridcommon.setCreative
import com.revenuecat.purchases.hybridcommon.setDisplayName
import com.revenuecat.purchases.hybridcommon.setEmail
import com.revenuecat.purchases.hybridcommon.setFBAnonymousID
import com.revenuecat.purchases.hybridcommon.setFirebaseAppInstanceID
import com.revenuecat.purchases.hybridcommon.setKeyword
import com.revenuecat.purchases.hybridcommon.setKochavaDeviceID
import com.revenuecat.purchases.hybridcommon.setMediaSource
import com.revenuecat.purchases.hybridcommon.setMixpanelDistinctID
import com.revenuecat.purchases.hybridcommon.setMparticleID
import com.revenuecat.purchases.hybridcommon.setOnesignalID
import com.revenuecat.purchases.hybridcommon.setOnesignalUserID
import com.revenuecat.purchases.hybridcommon.setPhoneNumber
import com.revenuecat.purchases.hybridcommon.setPushToken
import com.revenuecat.purchases.hybridcommon.setSingularDeviceID
import com.revenuecat.purchases.hybridcommon.setTenjinAnalyticsInstallationID
import com.revenuecat.purchases.hybridcommon.ErrorContainer
import com.revenuecat.purchases.hybridcommon.OnNullableResult
import com.revenuecat.purchases.hybridcommon.OnResult
import com.revenuecat.purchases.hybridcommon.OnResultAny
import com.revenuecat.purchases.hybridcommon.OnResultList
import com.revenuecat.purchases.hybridcommon.mappers.mapAsync
import com.revenuecat.purchases.interfaces.UpdatedCustomerInfoListener
import com.revenuecat.purchases.models.InAppMessageType
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import com.revenuecat.purchases.hybridcommon.canMakePayments as canPay
import com.revenuecat.purchases.hybridcommon.checkTrialOrIntroductoryPriceEligibility as eligibility
import com.revenuecat.purchases.hybridcommon.configure as setUp
import com.revenuecat.purchases.hybridcommon.getCachedVirtualCurrencies as cachedVirtualCurrencies
import com.revenuecat.purchases.hybridcommon.getCurrentOfferingForPlacement as offeringForPlacement
import com.revenuecat.purchases.hybridcommon.getCustomerInfo as customerInfo
import com.revenuecat.purchases.hybridcommon.getOfferings as offerings
import com.revenuecat.purchases.hybridcommon.getProductInfo as products
import com.revenuecat.purchases.hybridcommon.getStorefront as storefront
import com.revenuecat.purchases.hybridcommon.getVirtualCurrencies as virtualCurrencies
import com.revenuecat.purchases.hybridcommon.logIn as logInAs
import com.revenuecat.purchases.hybridcommon.logOut as logOutNow
import com.revenuecat.purchases.hybridcommon.overridePreferredLocale as preferLocale
import com.revenuecat.purchases.hybridcommon.purchasePackage as buyPackage
import com.revenuecat.purchases.hybridcommon.purchaseProduct as buyProduct
import com.revenuecat.purchases.hybridcommon.purchaseSubscriptionOption as buyOption
import com.revenuecat.purchases.hybridcommon.restorePurchases as restore
import com.revenuecat.purchases.hybridcommon.setLogHandler as handleLogs
import com.revenuecat.purchases.hybridcommon.setLogLevel as logLevel
import com.revenuecat.purchases.hybridcommon.setProxyURLString as proxy
import com.revenuecat.purchases.hybridcommon.syncAttributesAndOfferingsIfNeeded as syncAttributes
import com.revenuecat.purchases.hybridcommon.syncPurchases as sync

/** The name and version RevenueCat's servers see, as each of its hybrid SDKs sends its own. */
private val platformInfo = PlatformInfo("sveltynx", "0.0.0")

/**
 * RevenueCat's SDK, through purchases-hybrid-common: the library that its SDKs for React Native,
 * Flutter and Capacitor share. It gives the same maps, so JavaScript gets what
 * react-native-purchases gives. Async functions answer `{ value }` or `{ error }`, as an error of
 * RevenueCat has more than a code and a message.
 */
class PurchasesModule : Module() {
	/** Whether JavaScript listens to the customer, which it does from `configure` on. */
	private var listening = false

	init {
		function("configure") { args ->
			val options = args.options(0)
			val dangerous = if (options.booleanOrNull("forceAllowTestStoreInReleaseBuilds") == true) {
				DangerousSettings(autoSyncPurchases = true).also { it.forceAllowTestStoreInReleaseBuilds() }
			} else {
				DangerousSettings(autoSyncPurchases = true)
			}
			setUp(
				context = context,
				apiKey = options.string("apiKey"),
				appUserID = options.stringOrNull("appUserID"),
				purchasesAreCompletedBy = options.stringOrNull("purchasesAreCompletedBy"),
				platformInfo = platformInfo,
				store = Store.PLAY_STORE,
				dangerousSettings = dangerous,
				shouldShowInAppMessagesAutomatically = options.booleanOrNull("shouldShowInAppMessagesAutomatically"),
				verificationMode = options.stringOrNull("entitlementVerificationMode"),
				pendingTransactionsForPrepaidPlansEnabled = options.booleanOrNull("pendingTransactionsForPrepaidPlansEnabled"),
				diagnosticsEnabled = options.booleanOrNull("diagnosticsEnabled"),
				automaticDeviceIdentifierCollectionEnabled = options.booleanOrNull("automaticDeviceIdentifierCollectionEnabled"),
				preferredLocale = options.stringOrNull("preferredUILocaleOverride"),
				deviceIdentifierCollectionMode = options.stringOrNull("deviceIdentifierCollectionMode"),
			)
			if (listening) listen()
		}
		function("isConfigured") { Purchases.isConfigured }
		function("setLogLevel") { args -> logLevel(args.string(0)) }
		function("setProxyURL") { args -> proxy(args.stringOrNull(0)) }
		function("getAppUserID") { configured().appUserID }
		function("isAnonymous") { configured().isAnonymous }
		function("invalidateCustomerInfoCache") { configured().invalidateCustomerInfoCache() }
		function("overridePreferredLocale") { args -> preferLocale(args.stringOrNull(0)) }
		function("invalidateVirtualCurrenciesCache") { configured().invalidateVirtualCurrenciesCache() }
		function("getCachedVirtualCurrencies") { cachedVirtualCurrencies() }
		function("collectDeviceIdentifiers") { collectDeviceIdentifiers() }
		@Suppress("DEPRECATION")
		function("setAllowSharingStoreAccount") { args -> configured().allowSharingPlayStoreAccount = args.boolean(0) }
		function("syncPurchases") { configured().syncPurchases() }
		function("setAttributes") { args ->
			val attributes = args.options(0)
			setAttributes(attributes.keys.associateWith { attributes.stringOrNull(it) })
		}
		function("setAttribute") { args -> attribute(args.string(0), args.stringOrNull(1)) }

		asyncFunction("getOfferings") { result { offerings(it) } }
		asyncFunction("getCurrentOfferingForPlacement") { args ->
			val placement = args.string(0)
			nullableResult { offeringForPlacement(placement, it) }
		}
		asyncFunction("syncAttributesAndOfferingsIfNeeded") { result { syncAttributes(it) } }
		asyncFunction("getProducts") { args ->
			val ids = args.list(0).let { list -> (0 until list.size).map { list.string(it) } }
			val type = args.string(1)
			suspendCancellableCoroutine { answer ->
				products(ids, type, object : OnResultList {
					override fun onReceived(map: List<Map<String, *>>) = answer.resume(mapOf("value" to map))
					override fun onError(errorContainer: ErrorContainer) = answer.resume(failure(errorContainer))
				})
			}
		}
		asyncFunction("purchaseProduct", Dispatchers.Main) { args ->
			val id = args.string(0)
			val type = args.string(1)
			val change = args.options(2)
			result {
				buyProduct(
					activity = activity,
					productIdentifier = id,
					type = type,
					googleBasePlanId = null,
					googleOldProductId = change.stringOrNull("oldProductIdentifier"),
					googleReplacementModeInt = change.intOrNull("prorationMode"),
					googleIsPersonalizedPrice = change.booleanOrNull("isPersonalizedPrice"),
					presentedOfferingContext = change.mapOrNull("presentedOfferingContext"),
					onResult = it,
					storeReplacementModeString = change.stringOrNull("replacementMode"),
				)
			}
		}
		asyncFunction("purchasePackage", Dispatchers.Main) { args ->
			val id = args.string(0)
			val context = plain(args.options(1)) as Map<String, Any?>
			val change = args.options(2)
			result {
				buyPackage(
					activity = activity,
					packageIdentifier = id,
					presentedOfferingContext = context,
					googleOldProductId = change.stringOrNull("oldProductIdentifier"),
					googleReplacementModeInt = change.intOrNull("prorationMode"),
					googleIsPersonalizedPrice = change.booleanOrNull("isPersonalizedPrice"),
					onResult = it,
					storeReplacementModeString = change.stringOrNull("replacementMode"),
				)
			}
		}
		asyncFunction("purchaseSubscriptionOption", Dispatchers.Main) { args ->
			val product = args.string(0)
			val option = args.string(1)
			val change = args.options(2)
			result {
				buyOption(
					activity = activity,
					productIdentifier = product,
					optionIdentifier = option,
					googleOldProductId = change.stringOrNull("oldProductIdentifier"),
					googleReplacementModeInt = change.intOrNull("prorationMode"),
					googleIsPersonalizedPrice = change.booleanOrNull("isPersonalizedPrice"),
					presentedOfferingContext = change.mapOrNull("presentedOfferingContext"),
					onResult = it,
					storeReplacementModeString = change.stringOrNull("replacementMode"),
				)
			}
		}
		asyncFunction("restorePurchases") { result { restore(it) } }
		asyncFunction("getCustomerInfo") { result { customerInfo(it) } }
		asyncFunction("syncPurchases") { result { sync(it) } }
		asyncFunction("logIn") { args ->
			val id = args.string(0)
			result { logInAs(id, it) }
		}
		asyncFunction("logOut") { result { logOutNow(it) } }
		asyncFunction("getStorefront") {
			configured()
			suspendCancellableCoroutine { answer -> storefront { answer.resume(mapOf("value" to it)) } }
		}
		asyncFunction("checkTrialOrIntroductoryPriceEligibility") { args ->
			val ids = args.list(0).let { list -> (0 until list.size).map { list.string(it) } }
			mapOf("value" to eligibility(ids))
		}
		asyncFunction("canMakePayments") { args ->
			val features = args.list(0).let { list -> (0 until list.size).map { list.int(it) } }
			suspendCancellableCoroutine { answer ->
				canPay(context, features, object : OnResultAny<Boolean> {
					override fun onReceived(result: Boolean) = answer.resume(mapOf("value" to result))
					override fun onError(errorContainer: ErrorContainer?) = answer.resume(
						errorContainer?.let(::failure) ?: mapOf("value" to false),
					)
				})
			}
		}
		asyncFunction("getVirtualCurrencies") { result { virtualCurrencies(it) } }
		asyncFunction("showInAppMessages", Dispatchers.Main) { args ->
			val types = args.listOrNull(0)?.let { list ->
				(0 until list.size).map { InAppMessageType.entries[list.int(it)] }
			}
			if (types == null) configured().showInAppMessagesIfNeeded(activity)
			else configured().showInAppMessagesIfNeeded(activity, types)
			mapOf("value" to null)
		}
	}

	override fun onObserve(event: String, observed: Boolean) {
		when (event) {
			"customerInfo" -> {
				listening = observed
				if (observed) listen() else if (Purchases.isConfigured) {
					Purchases.sharedInstance.updatedCustomerInfoListener = null
				}
			}
			// The SDK writes to Logcat only without a handler, so this one does too.
			"log" -> if (observed) handleLogs { log ->
				val priority = when (log["logLevel"]) {
					"VERBOSE" -> Log.VERBOSE
					"DEBUG" -> Log.DEBUG
					"WARN" -> Log.WARN
					"ERROR" -> Log.ERROR
					else -> Log.INFO
				}
				Log.println(priority, "Purchases", log["message"].orEmpty())
				emit("log", log)
			}
		}
	}

	override fun onDestroy() {
		if (Purchases.isConfigured) Purchases.sharedInstance.updatedCustomerInfoListener = null
	}

	/** The SDK outlives a reload of the page, so the page that listens now gets the updates. */
	private fun listen() {
		if (!Purchases.isConfigured) return
		Purchases.sharedInstance.updatedCustomerInfoListener = UpdatedCustomerInfoListener { info ->
			info.mapAsync { emit("customerInfo", it) }
		}
	}

	private fun configured(): Purchases {
		if (!Purchases.isConfigured) {
			throw ModuleError("ERR_NOT_CONFIGURED", "Call Purchases.configure({ apiKey }) first")
		}
		return Purchases.sharedInstance
	}

	private suspend fun result(start: (OnResult) -> Unit): Map<String, Any?> {
		configured()
		return suspendCancellableCoroutine { answer ->
			start(object : OnResult {
				override fun onReceived(map: Map<String, *>) = answer.resume(mapOf("value" to map))
				override fun onError(errorContainer: ErrorContainer) = answer.resume(failure(errorContainer))
			})
		}
	}

	private suspend fun nullableResult(start: (OnNullableResult) -> Unit): Map<String, Any?> {
		configured()
		return suspendCancellableCoroutine { answer ->
			start(object : OnNullableResult {
				override fun onReceived(map: Map<String, *>?) = answer.resume(mapOf("value" to map))
				override fun onError(errorContainer: ErrorContainer) = answer.resume(failure(errorContainer))
			})
		}
	}

	private fun attribute(name: String, value: String?) {
		configured()
		when (name) {
			"email" -> setEmail(value)
			"phoneNumber" -> setPhoneNumber(value)
			"displayName" -> setDisplayName(value)
			"pushToken" -> setPushToken(value)
			"adjustID" -> setAdjustID(value)
			"appsflyerID" -> setAppsflyerID(value)
			"fbAnonymousID" -> setFBAnonymousID(value)
			"mparticleID" -> setMparticleID(value)
			"cleverTapID" -> setCleverTapID(value)
			"mixpanelDistinctID" -> setMixpanelDistinctID(value)
			"firebaseAppInstanceID" -> setFirebaseAppInstanceID(value)
			"tenjinAnalyticsInstallationID" -> setTenjinAnalyticsInstallationID(value)
			"kochavaDeviceID" -> setKochavaDeviceID(value)
			"singularDeviceID" -> setSingularDeviceID(value)
			"onesignalID" -> setOnesignalID(value)
			"onesignalUserID" -> setOnesignalUserID(value)
			"airshipChannelID" -> setAirshipChannelID(value)
			"mediaSource" -> setMediaSource(value)
			"campaign" -> setCampaign(value)
			"adGroup" -> setAdGroup(value)
			"ad" -> setAd(value)
			"keyword" -> setKeyword(value)
			"creative" -> setCreative(value)
			else -> throw ModuleError("ERR_INVALID_ARGUMENT", "There is no attribute $name")
		}
	}
}

private fun failure(error: ErrorContainer): Map<String, Any?> =
	mapOf("error" to error.info + mapOf("code" to error.code, "message" to error.message))

/** What JavaScript gave, as plain maps and lists for RevenueCat. */
internal fun plain(value: Any?): Any? = when (value) {
	is Options -> value.keys.associateWith { plain(value[it]) }
	is Args -> (0 until value.size).map { plain(value[it]) }
	else -> value
}

@Suppress("UNCHECKED_CAST")
private fun Options.mapOrNull(key: String): Map<String, Any?>? = (this[key] as? Options)?.let { plain(it) as Map<String, Any?> }
