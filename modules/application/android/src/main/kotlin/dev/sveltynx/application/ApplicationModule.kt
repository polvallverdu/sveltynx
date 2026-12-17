package dev.sveltynx.application

import android.annotation.SuppressLint
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.RemoteException
import android.provider.Settings
import com.android.installreferrer.api.InstallReferrerClient
import com.android.installreferrer.api.InstallReferrerClient.InstallReferrerResponse
import com.android.installreferrer.api.InstallReferrerStateListener
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class ApplicationModule : Module() {
	init {
		function("info") {
			val info = packageInfo()
			mapOf(
				"applicationName" to context.applicationInfo.loadLabel(context.packageManager).toString(),
				"applicationId" to context.packageName,
				"nativeApplicationVersion" to info.versionName,
				"nativeBuildVersion" to code(info).toInt().toString(),
				"androidId" to androidId(),
			)
		}
		asyncFunction("installationTime") { packageInfo().firstInstallTime.toDouble() }
		asyncFunction("lastUpdateTime") { packageInfo().lastUpdateTime.toDouble() }
		asyncFunction("installReferrer") { installReferrer() }
	}

	@SuppressLint("HardwareIds")
	private fun androidId(): String? =
		Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)

	private fun packageInfo(): PackageInfo = try {
		if (Build.VERSION.SDK_INT >= 33) {
			context.packageManager.getPackageInfo(context.packageName, PackageManager.PackageInfoFlags.of(0))
		} else {
			@Suppress("DEPRECATION")
			context.packageManager.getPackageInfo(context.packageName, 0)
		}
	} catch (error: PackageManager.NameNotFoundException) {
		throw ModuleError(
			"ERR_APPLICATION_PACKAGE_NAME_NOT_FOUND",
			"Unable to get install time of this application. Could not get package info or package name.",
			error,
		)
	}

	private fun code(info: PackageInfo): Long =
		if (Build.VERSION.SDK_INT >= 28) info.longVersionCode
		else @Suppress("DEPRECATION") info.versionCode.toLong()

	private suspend fun installReferrer(): String = suspendCancellableCoroutine { continuation ->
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
}
