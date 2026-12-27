package dev.sveltynx.application

import android.content.Context
import dev.sveltynx.ModuleError

/** Meta Quest has no Play Store to say where the user found the app. */
@Suppress("UNUSED_PARAMETER")
internal suspend fun installReferrer(context: Context): String = throw ModuleError(
	"ERR_APPLICATION_INSTALL_REFERRER_UNAVAILABLE",
	"Meta Quest has no Play Store, so there is no install referrer",
)
