package dev.sveltynx.device

import android.app.ActivityManager
import android.app.UiModeManager
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.SystemClock
import android.provider.Settings
import android.util.DisplayMetrics
import com.facebook.device.yearclass.YearClass
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import java.io.File
import java.util.Locale
import kotlin.math.pow
import kotlin.math.sqrt

/** `DeviceType` of JavaScript. */
private const val UNKNOWN = 0
private const val PHONE = 1
private const val TABLET = 2
private const val TV = 4

/** The signs of an emulator that react-native-device-info looks for, as Expo does. */
private val isEmulator: Boolean
	get() = Build.FINGERPRINT.startsWith("generic") ||
		Build.FINGERPRINT.startsWith("unknown") ||
		Build.MODEL.contains("google_sdk") ||
		Build.MODEL.lowercase(Locale.ROOT).contains("droid4x") ||
		Build.MODEL.contains("Emulator") ||
		Build.MODEL.contains("Android SDK built for x86") ||
		Build.MANUFACTURER.contains("Genymotion") ||
		Build.HARDWARE.contains("goldfish") ||
		Build.HARDWARE.contains("ranchu") ||
		Build.HARDWARE.contains("vbox86") ||
		Build.PRODUCT.contains("sdk") ||
		Build.PRODUCT.contains("google_sdk") ||
		Build.PRODUCT.contains("sdk_google") ||
		Build.PRODUCT.contains("sdk_x86") ||
		Build.PRODUCT.contains("vbox86p") ||
		Build.PRODUCT.contains("emulator") ||
		Build.PRODUCT.contains("simulator") ||
		Build.BOARD.lowercase(Locale.ROOT).contains("nox") ||
		Build.BOOTLOADER.lowercase(Locale.ROOT).contains("nox") ||
		Build.HARDWARE.lowercase(Locale.ROOT).contains("nox") ||
		Build.PRODUCT.lowercase(Locale.ROOT).contains("nox") ||
		(Build.BRAND.startsWith("generic") && Build.DEVICE.startsWith("generic"))

class DeviceModule : Module() {
	init {
		function("info") {
			val memory = ActivityManager.MemoryInfo()
			(context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(memory)
			mapOf(
				"isDevice" to !isEmulator,
				"brand" to Build.BRAND,
				"manufacturer" to Build.MANUFACTURER,
				"modelName" to Build.MODEL,
				"designName" to Build.DEVICE,
				"productName" to Build.PRODUCT,
				"deviceYearClass" to YearClass.get(context),
				"totalMemory" to memory.totalMem,
				"deviceType" to type(),
				"supportedCpuArchitectures" to Build.SUPPORTED_ABIS?.takeIf { it.isNotEmpty() }?.toList(),
				"osName" to (Build.VERSION.BASE_OS.takeIf { it.isNotEmpty() } ?: "Android"),
				"osVersion" to Build.VERSION.RELEASE,
				"osBuildId" to Build.DISPLAY,
				"osInternalBuildId" to Build.ID,
				"osBuildFingerprint" to Build.FINGERPRINT,
				"platformApiLevel" to Build.VERSION.SDK_INT,
				"deviceName" to name(),
			)
		}
		asyncFunction("getDeviceType") { type() }
		asyncFunction("getUptime") { SystemClock.uptimeMillis().toDouble() }
		asyncFunction("getMaxMemory") {
			Runtime.getRuntime().maxMemory().let { if (it == Long.MAX_VALUE) -1.0 else it.toDouble() }
		}
		asyncFunction("isRooted") {
			!isEmulator && Build.TAGS?.contains("test-keys") == true ||
				File("/system/app/Superuser.apk").exists() ||
				!isEmulator && File("/system/xbin/su").exists()
		}
		asyncFunction("isSideLoadingEnabled") {
			try {
				context.packageManager.canRequestPackageInstalls()
			} catch (error: SecurityException) {
				throw ModuleError(
					"ERR_MISSING_REQUEST_INSTALL_PACKAGES_PERMISSION",
					"Device.isSideLoadingEnabledAsync() could not read whether sideloading is allowed, because " +
						"Android refuses the check to apps that do not declare the REQUEST_INSTALL_PACKAGES " +
						"permission. Add `<uses-permission android:name=\"android.permission.REQUEST_INSTALL_PACKAGES\" />` " +
						"to the manifest of the app if it installs APKs. Google Play restricts this permission to " +
						"apps whose core purpose is installing other apps.",
					error,
				)
			}
		}
		asyncFunction("getPlatformFeatures") {
			context.packageManager.systemAvailableFeatures.mapNotNull { it?.name }
		}
		asyncFunction("hasPlatformFeature") { args -> context.packageManager.hasSystemFeature(args.string(0)) }
	}

	private fun name(): String? =
		if (Build.VERSION.SDK_INT <= 31) Settings.Secure.getString(context.contentResolver, "bluetooth_name")
		else Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME)

	private fun type(): Int {
		// Fire TV is Android without the TV mode.
		if (context.packageManager.hasSystemFeature("amazon.hardware.fire_tv")) return TV
		val ui = context.getSystemService(Context.UI_MODE_SERVICE) as UiModeManager?
		if (ui != null && ui.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION) return TV
		val width = context.resources.configuration.smallestScreenWidthDp
		if (width != Configuration.SMALLEST_SCREEN_WIDTH_DP_UNDEFINED) return if (width >= 600) TABLET else PHONE
		return typeBySize()
	}

	private fun typeBySize(): Int {
		val inches = if (Build.VERSION.SDK_INT >= 30) {
			val bounds = activity.windowManager.currentWindowMetrics.bounds
			val density = context.resources.configuration.densityDpi.toDouble()
			sqrt((bounds.width() / density).pow(2) + (bounds.height() / density).pow(2))
		} else {
			val metrics = DisplayMetrics()
			@Suppress("DEPRECATION")
			activity.windowManager.defaultDisplay.getRealMetrics(metrics)
			sqrt((metrics.widthPixels / metrics.xdpi.toDouble()).pow(2) + (metrics.heightPixels / metrics.ydpi.toDouble()).pow(2))
		}
		return when {
			inches in 3.0..6.9 -> PHONE
			inches > 6.9 && inches <= 18.0 -> TABLET
			else -> UNKNOWN
		}
	}
}
