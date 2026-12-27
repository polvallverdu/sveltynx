package dev.sveltynx.xr

import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.lifecycle.findViewTreeLifecycleOwner
import androidx.lifecycle.findViewTreeViewModelStoreOwner
import androidx.lifecycle.setViewTreeLifecycleOwner
import androidx.lifecycle.setViewTreeViewModelStoreOwner
import androidx.savedstate.findViewTreeSavedStateRegistryOwner
import androidx.savedstate.setViewTreeSavedStateRegistryOwner
import com.lynx.react.bridge.ReadableMap
import com.lynx.tasm.LynxView
import com.lynx.tasm.transfer.LynxTransferListener

/**
 * Takes the parts of the page that `<Panel>` marks and gives them to the backend as panels in space.
 * Lynx's `transfer-view` element lays out and draws its children in a view of its own, with its own touch
 * handling, which this listener can then put in another window. Each one's id starts with [PREFIX].
 */
internal class Panels(
	private val activity: ComponentActivity,
	private val backend: ImmersiveBackend,
) : LynxTransferListener {
	private val open = mutableMapOf<String, AutoCloseable>()
	private var page: LynxView? = null

	/** Listens on the page's view. False if there is none yet. */
	fun listen(): Boolean {
		if (page != null) return true
		val found = find(activity.window.decorView) ?: return false
		found.registerTransferListener(this)
		page = found
		return true
	}

	override fun onCreate(id: String, view: View, dataset: ReadableMap?): Boolean {
		if (!id.startsWith(PREFIX)) return false
		val density = activity.resources.displayMetrics.density
		val values = dataset?.toHashMap().orEmpty()
		// A dataset's values may come as text.
		fun number(key: String): Double? = when (val value = values[key]) {
			is Number -> value.toDouble()
			is String -> value.toDoubleOrNull()
			else -> null
		}
		val place = PanelPlace(
			width = ((number("width") ?: 400.0) * density).toInt().coerceAtLeast(1),
			height = ((number("height") ?: 300.0) * density).toInt().coerceAtLeast(1),
			x = number("x")?.toFloat(),
			y = (number("y") ?: 0.0).toFloat(),
			z = (number("z") ?: 0.0).toFloat(),
		)
		val frame = FrameLayout(activity).apply {
			addView(view, FrameLayout.LayoutParams(place.width, place.height))
			// The page's Compose views look for the activity's lifecycle from the root of their window,
			// which the backend's window makes. This runs before they are attached.
			addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
				override fun onViewAttachedToWindow(attached: View) {
					val root = attached.rootView
					if (root.findViewTreeLifecycleOwner() == null) root.setViewTreeLifecycleOwner(activity)
					if (root.findViewTreeViewModelStoreOwner() == null) root.setViewTreeViewModelStoreOwner(activity)
					if (root.findViewTreeSavedStateRegistryOwner() == null) root.setViewTreeSavedStateRegistryOwner(activity)
				}

				override fun onViewDetachedFromWindow(detached: View) {}
			})
		}
		val handle = try {
			backend.showPanel(activity, frame, place)
		} catch (error: Exception) {
			android.util.Log.w("SveltynxXR", "No panel in space", error)
			null
		}
		if (handle == null) {
			frame.removeView(view)
			return false
		}
		open.remove(id)?.close()
		open[id] = AutoCloseable {
			handle.close()
			frame.removeView(view)
		}
		return true
	}

	override fun onDatasetUpdate(id: String, dataset: ReadableMap?) {}

	override fun onRemove(id: String, view: View) {
		open.remove(id)?.close()
	}

	fun destroy() {
		page?.unregisterTransferListener(this)
		page = null
		for (handle in open.values) handle.close()
		open.clear()
	}

	private fun find(view: View): LynxView? {
		if (view is LynxView) return view
		if (view is ViewGroup) for (i in 0 until view.childCount) find(view.getChildAt(i))?.let { return it }
		return null
	}

	companion object {
		const val PREFIX = "sveltynx-xr-panel-"
	}
}
