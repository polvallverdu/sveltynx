package dev.sveltynx.notifications

import dev.sveltynx.ModuleError

/** For an app without a Firebase project. */
internal object Push {
	suspend fun token(): String = fail()

	suspend fun unregister(): Unit = fail()

	fun canRunTasks(): Unit = fail()

	private fun fail(): Nothing = throw ModuleError(
		"ERR_PUSH_NOT_CONFIGURED",
		"The app has no Firebase project. Set android.googleServicesFile in sveltynx.config.js, and build the app again",
	)
}
