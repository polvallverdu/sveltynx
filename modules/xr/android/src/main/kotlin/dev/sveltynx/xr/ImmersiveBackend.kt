package dev.sveltynx.xr

import android.view.Surface
import android.view.View
import androidx.activity.ComponentActivity

/** How the picture is laid around the user. */
enum class Projection(val js: String) {
	/** A large flat screen in front of the user. */
	FLAT("flat"),
	/** The half in front: an equirectangular picture on a hemisphere. */
	HALF("180"),
	/** All around: an equirectangular picture on a sphere. */
	FULL("360");

	companion object {
		fun of(js: String?) = entries.firstOrNull { it.js == js } ?: FLAT
	}
}

/** Where the two eyes' pictures are in a frame. */
enum class Stereo(val js: String) {
	MONO("mono"),
	/** The left eye on the left half. */
	SIDE_BY_SIDE("side-by-side"),
	/** The left eye on the top half. */
	TOP_BOTTOM("top-bottom");

	companion object {
		fun of(js: String?) = entries.firstOrNull { it.js == js } ?: MONO
	}
}

/** What the immersive space shows: one surface, which the module fills with a film or a picture. */
data class Scene(
	val projection: Projection,
	val stereo: Stereo,
	/** The size of a whole frame in pixels, both eyes together. 0 while unknown, as for a film before it loads. */
	val width: Int,
	val height: Int,
	/**
	 * What the module puts in front of the user: a button that closes the space, and the subtitles.
	 * The backend places this view in space, within reach, where it does not cover the picture.
	 */
	val controls: View,
)

/** The module's side. Every call comes on the main thread. */
interface SceneHost {
	/** The surface to draw on. Again with a new one after [ImmersiveBackend.update] made another. */
	fun surfaceReady(surface: Surface)

	/** The surface is going away: stop drawing on it before this returns. */
	fun surfaceGone(surface: Surface)

	/**
	 * The space closed without the module asking: the user went back, used the system's gesture or
	 * control, or the system took the space. Not after [ImmersiveBackend.close].
	 */
	fun closed()

	/** It could not open or went wrong. The space is closed as with [closed]. */
	fun failed(message: String)
}

/**
 * An immersive space on one kind of headset. Kept free of the headset's own types, so that Android XR
 * and Meta Quest each have one in their own source folder. Everything runs on the main thread, and
 * one scene is open at a time.
 */
interface ImmersiveBackend {
	/** Whether this device can open an immersive space. Asked once per page. */
	fun isSupported(activity: ComponentActivity): Boolean

	/**
	 * The most pixels on a side of a picture. A phone shows a small part of one at a time, on a small
	 * screen, and 4096 by 2048 takes 32 MB.
	 */
	val maxPictureSide: Int get() = 4096

	/** Opens the space and shows [scene]. Then [SceneHost.surfaceReady], or [SceneHost.failed]. */
	fun open(activity: ComponentActivity, scene: Scene, host: SceneHost)

	/** The size became known, or the projection or stereo changed, while it is open. */
	fun update(scene: Scene)

	/** Closes it, from the app. Calls [SceneHost.surfaceGone] first, but not [SceneHost.closed]. */
	fun close()

	/** The page's activity is going away. */
	fun destroy() = close()

	/** Whether [showPanel] can put a view in space here. A backend without panels keeps the default. */
	fun hasPanels(activity: ComponentActivity): Boolean = false

	/**
	 * Shows [view], a part of the page, as a panel in space, beside the app's own, until the returned
	 * handle closes. [view] is laid out and drawn by the page, at [panel]'s size. Null if it cannot.
	 */
	fun showPanel(activity: ComponentActivity, view: View, panel: PanelPlace): AutoCloseable? = null
}

/**
 * Where a panel goes: its size in pixels, and its place in metres from the middle of the app's own
 * panel. Without [x], just right of it.
 */
data class PanelPlace(val width: Int, val height: Int, val x: Float?, val y: Float, val z: Float)
