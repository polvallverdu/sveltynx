package dev.sveltynx.keepawake

import android.view.WindowManager
import dev.sveltynx.Module
import kotlinx.coroutines.Dispatchers

class KeepAwakeModule : Module() {
	/** Only the main thread touches it. */
	private val tags = mutableSetOf<String>()

	init {
		asyncFunction("activate", Dispatchers.Main) { args ->
			tags.add(args.string(0))
			update()
		}
		asyncFunction("deactivate", Dispatchers.Main) { args ->
			tags.remove(args.string(0))
			update()
		}
	}

	private fun update() {
		val window = activity.window
		if (tags.isEmpty()) window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
		else window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
	}

	override fun onDestroy() {
		// A task that asked got an error, as it has no screen.
		if (isInBackgroundTask) return
		tags.clear()
		update()
	}
}
