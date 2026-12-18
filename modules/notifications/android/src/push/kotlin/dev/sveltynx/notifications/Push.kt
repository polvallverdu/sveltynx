package dev.sveltynx.notifications

import com.google.android.gms.tasks.Task
import com.google.firebase.messaging.FirebaseMessaging
import dev.sveltynx.ModuleError
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine

/** The phone's address at Google's service. */
internal object Push {
	suspend fun token(): String = FirebaseMessaging.getInstance().token.result()

	fun canRunTasks() {}

	suspend fun unregister() {
		FirebaseMessaging.getInstance().deleteToken().result()
	}

	private suspend fun <Result> Task<Result>.result(): Result = suspendCancellableCoroutine { waiting ->
		addOnCompleteListener {
			val error = it.exception
			if (error == null) waiting.resume(it.result)
			else waiting.resumeWithException(ModuleError("ERR_PUSH_TOKEN", "Firebase: ${error.message}", error))
		}
	}
}
