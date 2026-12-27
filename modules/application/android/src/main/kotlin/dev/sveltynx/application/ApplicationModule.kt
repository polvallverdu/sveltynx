package dev.sveltynx.application

import android.annotation.SuppressLint
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import dev.sveltynx.Module
import dev.sveltynx.ModuleError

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
		asyncFunction("installReferrer") { installReferrer(context) }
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
}
