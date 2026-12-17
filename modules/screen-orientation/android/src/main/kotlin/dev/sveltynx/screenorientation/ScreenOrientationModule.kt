package dev.sveltynx.screenorientation

import android.content.ComponentCallbacks
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Build
import android.util.DisplayMetrics
import android.view.Surface
import android.view.WindowInsets
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.Dispatchers

/** What `OrientationLock` of JavaScript is, by its value. `OTHER` and `UNKNOWN` have no place. */
private val LOCKS = listOf(
	ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED,
	ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR,
	ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT,
	ActivityInfo.SCREEN_ORIENTATION_PORTRAIT,
	ActivityInfo.SCREEN_ORIENTATION_REVERSE_PORTRAIT,
	ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE,
	ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE,
	ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE,
)

private const val OTHER = 8

/** Every constant of `ActivityInfo` that an app can ask for. */
private val ATTRS = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED..ActivityInfo.SCREEN_ORIENTATION_LOCKED

class ScreenOrientationModule : Module() {
	private var initial: Int? = null
	private var callbacks: ComponentCallbacks? = null

	init {
		asyncFunction("lock", Dispatchers.Main) { args ->
			val lock = args.int(0)
			val attr = LOCKS.getOrNull(lock)
				?: throw ModuleError("ERR_INVALID_ARGUMENT", "An invalid OrientationLock was passed in: $lock")
			setRequested(attr)
		}
		asyncFunction("lockPlatform", Dispatchers.Main) { args ->
			val attr = args.int(0)
			if (attr !in ATTRS) {
				throw ModuleError(
					"ERR_INVALID_ARGUMENT",
					"Platform orientation $attr is not a valid Android orientation attr",
				)
			}
			setRequested(attr)
		}
		asyncFunction("getOrientation", Dispatchers.Main) { orientation() }
		asyncFunction("getOrientationLock", Dispatchers.Main) { lock() }
		asyncFunction("getPlatformOrientationLock", Dispatchers.Main) { activity.requestedOrientation }
		asyncFunction("supportsOrientationLock", Dispatchers.Main) { args -> args.int(0) in LOCKS.indices }
	}

	private fun setRequested(attr: Int) {
		if (initial == null) initial = activity.requestedOrientation
		activity.requestedOrientation = attr
	}

	/** An orientation that has no lock of its own is `OTHER`. */
	private fun lock(): Int {
		val attr = activity.requestedOrientation
		if (attr !in ATTRS) {
			throw ModuleError("ERR_ORIENTATION", "Could not get the current screen orientation lock")
		}
		return LOCKS.indexOf(attr).takeIf { it >= 0 } ?: OTHER
	}

	// Rotation is not the same on every phone, so this is the best that it can do.
	private fun orientation(): Int {
		val windowManager = activity.windowManager ?: return 0
		val rotation = if (Build.VERSION.SDK_INT >= 30) {
			activity.window.context.display?.rotation ?: return 0
		} else {
			@Suppress("DEPRECATION")
			windowManager.defaultDisplay.rotation
		}
		val metrics = if (Build.VERSION.SDK_INT >= 30) {
			val bounds = windowManager.currentWindowMetrics
			val insets = bounds.windowInsets.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars())
			DisplayMetrics().apply {
				widthPixels = bounds.bounds.width() - insets.left - insets.right
				heightPixels = bounds.bounds.height() - insets.top - insets.bottom
			}
		} else {
			@Suppress("DEPRECATION")
			DisplayMetrics().also(windowManager.defaultDisplay::getMetrics)
		}
		val isPortraitNatural =
			(rotation == Surface.ROTATION_0 || rotation == Surface.ROTATION_180) &&
				metrics.heightPixels > metrics.widthPixels ||
				(rotation == Surface.ROTATION_90 || rotation == Surface.ROTATION_270) &&
				metrics.widthPixels > metrics.heightPixels
		// PORTRAIT_UP 1, PORTRAIT_DOWN 2, LANDSCAPE_LEFT 3, LANDSCAPE_RIGHT 4.
		return if (isPortraitNatural) {
			when (rotation) {
				Surface.ROTATION_0 -> 1
				Surface.ROTATION_90 -> 4
				Surface.ROTATION_180 -> 2
				Surface.ROTATION_270 -> 3
				else -> 0
			}
		} else {
			when (rotation) {
				Surface.ROTATION_0 -> 4
				Surface.ROTATION_90 -> 2
				Surface.ROTATION_180 -> 3
				Surface.ROTATION_270 -> 1
				else -> 0
			}
		}
	}

	override fun onObserve(event: String, observed: Boolean) {
		stop()
		if (!observed) return
		callbacks = object : ComponentCallbacks {
			override fun onConfigurationChanged(newConfig: Configuration) {
				emit(
					"change",
					mapOf("orientationLock" to lock(), "orientationInfo" to mapOf("orientation" to orientation())),
				)
			}

			@Deprecated("Not used")
			override fun onLowMemory() {}
		}.also(activity::registerComponentCallbacks)
	}

	private fun stop() {
		callbacks?.let(activity::unregisterComponentCallbacks)
		callbacks = null
	}

	override fun onDestroy() {
		stop()
		// The lock is the page's, so a page that is gone takes it with it.
		initial?.let { activity.requestedOrientation = it }
	}
}
