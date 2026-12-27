package dev.sveltynx.notifications

import dev.sveltynx.ModuleError

/** For Meta Quest, which has no Firebase Cloud Messaging. Notifications made by the app still work. */
internal object Push {
	suspend fun token(): String = fail()

	suspend fun unregister(): Unit = fail()

	fun canRunTasks(): Unit = fail()

	private fun fail(): Nothing = throw ModuleError(
		"ERR_PUSH_NOT_AVAILABLE",
		"Meta Quest has no Firebase Cloud Messaging, so the app gets no push token there. Meta sends notifications of its own, set up in its Developer Dashboard",
	)
}
