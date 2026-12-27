package dev.sveltynx

import android.app.UiModeManager
import android.content.Context
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build

/** What kind of device the app runs on: a TV or a headset. Neither changes while the app runs. */
object DeviceKind {
	/** Android TV and Google TV. */
	@JvmStatic
	fun isTV(context: Context): Boolean {
		val modes = context.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
		return modes?.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION ||
			context.packageManager.hasSystemFeature(PackageManager.FEATURE_LEANBACK)
	}

	/** Android XR or Meta Quest, where the app is a window in the room. */
	@JvmStatic
	fun isHeadset(context: Context): Boolean = isAndroidXR(context) || isQuest

	/** Android XR, whose apps can place things in space. */
	@JvmStatic
	fun isAndroidXR(context: Context): Boolean {
		val features = context.packageManager
		return XR_FEATURES.any(features::hasSystemFeature)
	}

	/** Meta Quest, which is Android without Google Play services. */
	@JvmStatic
	val isQuest: Boolean
		get() = Build.MANUFACTURER.equals("Oculus", ignoreCase = true) ||
			(Build.MANUFACTURER.equals("Meta", ignoreCase = true) && Build.MODEL.contains("Quest", ignoreCase = true))

	private val XR_FEATURES = listOf("android.software.xr.api.spatial", "android.software.xr.api.openxr")
}
