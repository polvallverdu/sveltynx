package dev.sveltynx.dev

import android.widget.FrameLayout
import androidx.fragment.app.FragmentActivity

/**
 * Reads a QR code with the camera for the launcher. `@sveltynx/camera` has one in its own debug
 * code, so an app without that package has none.
 */
interface CodeScanner {
	/** Shows the camera over [parent], and calls [done] once: with the text, or with what went wrong. */
	fun scan(activity: FragmentActivity, parent: FrameLayout, done: (text: String?, problem: String?) -> Unit)

	companion object {
		fun find(): CodeScanner? = runCatching {
			Class.forName("dev.sveltynx.camera.DevCodeScanner").getDeclaredConstructor().newInstance() as CodeScanner
		}.getOrNull()
	}
}
