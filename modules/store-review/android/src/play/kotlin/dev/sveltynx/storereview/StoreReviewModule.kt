package dev.sveltynx.storereview

import android.content.pm.PackageManager
import com.google.android.play.core.review.ReviewManagerFactory
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class StoreReviewModule : Module() {
	init {
		asyncFunction("isAvailable") {
			try {
				context.packageManager.getPackageInfo("com.android.vending", 0)
				true
			} catch (_: PackageManager.NameNotFoundException) {
				false
			}
		}
		asyncFunction("requestReview", Dispatchers.Main) { review() }
		// `android.playStoreUrl` of sveltynx.config.js, which the CLI puts in the app's resources.
		function("storeUrl") {
			val id = context.resources.getIdentifier("sveltynx_play_store_url", "string", context.packageName)
			if (id == 0) null else context.getString(id).ifEmpty { null }
		}
	}

	private suspend fun review(): Unit = suspendCancellableCoroutine { continuation ->
		val manager = ReviewManagerFactory.create(context)
		manager.requestReviewFlow().addOnCompleteListener { request ->
			val info = if (request.isSuccessful) request.result else null
			when {
				!request.isSuccessful -> continuation.resumeWithException(
					ModuleError("ERR_RM_UNSUCCESSFUL_TASK", "Android ReviewManager task was not successful"),
				)
				info == null -> continuation.resumeWithException(
					ModuleError("ERR_RM_TASK", "Android ReviewManager task failed"),
				)
				else -> manager.launchReviewFlow(activity, info).addOnCompleteListener { flow ->
					if (flow.isSuccessful) continuation.resume(Unit)
					else continuation.resumeWithException(
						ModuleError("ERR_RM_TASK", "Android ReviewManager task failed"),
					)
				}
			}
		}
	}
}
