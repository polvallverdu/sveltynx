package dev.sveltynx.application

import android.content.Context
import android.os.RemoteException
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerClient.InstallReferrerResponse
import com.android.installreferrer.api.InstallReferrerStateListener
import dev.sveltynx.ModuleError
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** What the Play Store says about where the user found the app. */
internal suspend fun installReferrer(context: Context): String = suspendCancellableCoroutine { continuation ->
	val client = InstallReferrerClient.newBuilder(context).build()
	continuation.invokeOnCancellation { client.endConnection() }
	client.startConnection(object : InstallReferrerStateListener {
		override fun onInstallReferrerSetupFinished(responseCode: Int) {
			if (!continuation.isActive) return
			when (responseCode) {
				InstallReferrerResponse.OK -> try {
					continuation.resume(client.installReferrer.installReferrer.orEmpty())
				} catch (error: RemoteException) {
					continuation.resumeWithException(
						ModuleError(
							"ERR_APPLICATION_INSTALL_REFERRER_REMOTE_EXCEPTION",
							"RemoteException getting install referrer information. This may happen if the process hosting the remote object is no longer available.",
							error,
						),
					)
				}
				InstallReferrerResponse.FEATURE_NOT_SUPPORTED -> continuation.resumeWithException(
					ModuleError(
						"ERR_APPLICATION_INSTALL_REFERRER_UNAVAILABLE",
						"The current Play Store app doesn't provide the installation referrer API, or the Play Store may not be installed.",
					),
				)
				else -> continuation.resumeWithException(
					ModuleError(
						"ERR_APPLICATION_INSTALL_REFERRER",
						"General error retrieving the install referrer: response code $responseCode",
					),
				)
			}
			client.endConnection()
		}

		override fun onInstallReferrerServiceDisconnected() {
			if (continuation.isActive) {
				continuation.resumeWithException(
					ModuleError(
						"ERR_APPLICATION_INSTALL_REFERRER_SERVICE_DISCONNECTED",
						"Connection to install referrer service was lost.",
					),
				)
			}
		}
	})
}
