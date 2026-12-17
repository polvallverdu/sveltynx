package dev.sveltynx.brightness

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.view.WindowManager
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.core.content.edit
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.Dispatchers
import kotlin.math.roundToInt

private const val AUTOMATIC = Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC
private const val MANUAL = Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL

class BrightnessModule : Module() {
	private val resolver get() = context.contentResolver

	init {
		asyncFunction("getPermissions") { permission() }
		asyncFunction("requestPermissions", Dispatchers.Main) { request() }
		// The window can only be changed from the main thread.
		asyncFunction("setBrightness", Dispatchers.Main) { args ->
			val attributes = activity.window.attributes
			attributes.screenBrightness = args.double(0).toFloat()
			activity.window.attributes = attributes
		}
		asyncFunction("getBrightness", Dispatchers.Main) {
			val set = activity.window.attributes.screenBrightness
			// Without one, the window follows the phone.
			if (set == WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE) system() else set
		}
		asyncFunction("getSystemBrightness") { system() }
		asyncFunction("setSystemBrightness") { args ->
			mustWrite()
			// Only the manual mode lets the value count, and it turns the automatic one off.
			Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE, MANUAL)
			// Android's scale is 1 to 255, as 0 would turn the screen off.
			Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS, (args.double(0) * 254 + 1).roundToInt())
		}
		asyncFunction("restoreSystemBrightness", Dispatchers.Main) {
			val attributes = activity.window.attributes
			attributes.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
			activity.window.attributes = attributes
		}
		asyncFunction("isUsingSystemBrightness", Dispatchers.Main) {
			activity.window.attributes.screenBrightness == WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
		}
		asyncFunction("getSystemBrightnessMode") {
			when (Settings.System.getInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE, MANUAL)) {
				AUTOMATIC -> 1
				MANUAL -> 2
				else -> 0
			}
		}
		asyncFunction("setSystemBrightnessMode") { args ->
			mustWrite()
			val mode = when (val value = args.int(0)) {
				1 -> AUTOMATIC
				2 -> MANUAL
				else -> throw ModuleError("ERR_INVALID_ARGUMENT", "Unsupported brightness mode $value")
			}
			Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE, mode)
		}
	}

	/** The phone's, from 0 to 1. Its own settings have no value when nobody ever set one. */
	private fun system(): Double {
		val mode = Settings.System.getInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE, MANUAL)
		return if (mode == AUTOMATIC) {
			// The user's lean of the automatic one, from -1 to 1. It can be read, and not set.
			(Settings.System.getFloat(resolver, "screen_auto_brightness_adj", 0f) + 1.0) / 2
		} else {
			(Settings.System.getInt(resolver, Settings.System.SCREEN_BRIGHTNESS, 128) - 1) / 254.0
		}
	}

	// The user can change this one in the settings at any time, so it is asked each time.
	private fun mustWrite() {
		if (!Settings.System.canWrite(context)) {
			throw ModuleError("ERR_BRIGHTNESS_PERMISSIONS", "WRITE_SETTINGS permission has not been granted")
		}
	}

	private fun asked() = context.getSharedPreferences("sveltynx-brightness", Context.MODE_PRIVATE)

	private fun permission(): Map<String, Any?> {
		val granted = Settings.System.canWrite(context)
		return permissionResponse(
			if (granted) "granted" else if (asked().getBoolean("asked", false)) "denied" else "undetermined",
			canAskAgain = true,
		)
	}

	private suspend fun request(): Map<String, Any?> {
		if (!Settings.System.canWrite(context)) {
			val intent = Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:${context.packageName}"))
			launch(StartActivityForResult(), intent)
			asked().edit { putBoolean("asked", true) }
		}
		return permission()
	}
}
