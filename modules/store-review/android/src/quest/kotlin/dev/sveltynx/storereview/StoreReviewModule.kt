package dev.sveltynx.storereview

import dev.sveltynx.Module

/**
 * For Meta Quest, which has no Play Store to rate the app in. `requestReview` then does nothing, as
 * where the Play Store is missing, and `storeUrl` has no page of the Play Store to open.
 */
class StoreReviewModule : Module() {
	init {
		asyncFunction("isAvailable") { false }
		function("storeUrl") { null }
	}
}
