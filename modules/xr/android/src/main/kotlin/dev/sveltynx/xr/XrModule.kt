package dev.sveltynx.xr

import android.view.Surface
import androidx.activity.OnBackPressedCallback
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.video.VideoPlayer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Shows a film or a picture around the user: in the headset's immersive space where there is one,
 * else over the whole screen in [LookAroundBackend]. One at a time. JavaScript names each by a token,
 * and hears `closed` when the user or the system closed it.
 */
class XrModule : Module() {
	private val headset: ImmersiveBackend? by lazy { Headset.backend() }
	private val isHeadsetSupported by lazy {
		try {
			headset?.isSupported(activity) == true
		} catch (error: Throwable) {
			android.util.Log.w("SveltynxXR", "No immersive space", error)
			false
		}
	}
	private var shown: Shown? = null
	private var panels: Panels? = null
	/** The token of the last open, while its picture is still being read. */
	private var latest = 0

	init {
		function("isSupported") { isHeadsetSupported }
		asyncFunction("openVideo", on = Dispatchers.Main) { args ->
			val token = args.int(0)
			latest = token
			val player = args.sharedObject<VideoPlayer>(1)
			show(token, FilmContent(player), player, Projection.of(args.stringOrNull(2)), Stereo.of(args.stringOrNull(3)))
		}
		asyncFunction("openImage", on = Dispatchers.Main) { args ->
			val token = args.int(0)
			latest = token
			val address = args.string(1)
			val maxSide = (if (isHeadsetSupported) headset!! else LookAroundBackend()).maxPictureSide
			val bitmap = withContext(Dispatchers.IO) { PictureContent.load(context, address, maxSide) }
			// Closed, or another opened, while it was read.
			if (latest != token) {
				bitmap.recycle()
				return@asyncFunction null
			}
			show(token, PictureContent(bitmap), null, Projection.of(args.stringOrNull(2)), Stereo.of(args.stringOrNull(3)))
		}
		function("update") { args ->
			val target = shown?.takeIf { it.token == args.int(0) } ?: return@function null
			target.scene = target.scene.copy(projection = Projection.of(args.stringOrNull(1)), stereo = Stereo.of(args.stringOrNull(2)))
			target.backend.update(target.scene)
			null
		}
		function("close") { args ->
			val token = args.int(0)
			if (latest == token) latest = 0
			shown?.takeIf { it.token == token }?.let {
				it.backend.close()
				it.finish()
			}
			null
		}
		function("isImmersive") { shown != null }
		// `<Panel>` asks before it is drawn, so the page's view is listened to before its parts come.
		function("hasPanels") {
			val backend = headset?.takeIf { isHeadsetSupported && it.hasPanels(activity) } ?: return@function false
			val listener = panels ?: Panels(activity, backend).also { panels = it }
			listener.listen()
		}
	}

	private fun show(token: Int, content: Content, player: VideoPlayer?, projection: Projection, stereo: Stereo): Any? {
		shown?.let {
			it.backend.close()
			it.finish()
		}
		val backend = if (isHeadsetSupported) headset!! else LookAroundBackend()
		lateinit var opened: Shown
		val controls = Controls(activity, player?.exo) { opened.userClosed() }
		opened = Shown(token, content, Scene(projection, stereo, content.width, content.height, controls), backend, controls)
		shown = opened
		content.onSize = {
			opened.scene = opened.scene.copy(width = content.width, height = content.height)
			if (shown === opened) backend.update(opened.scene)
		}
		content.onGone = { opened.userClosed() }
		// The last callback goes first, before the page's own.
		activity.onBackPressedDispatcher.addCallback(opened.back)
		try {
			backend.open(activity, opened.scene, opened)
		} catch (error: Exception) {
			opened.finish()
			throw ModuleError("ERR_XR_OPEN", error.message ?: "The immersive view did not open", error)
		}
		return null
	}

	private inner class Shown(
		val token: Int,
		val content: Content,
		var scene: Scene,
		val backend: ImmersiveBackend,
		val controls: Controls,
	) : SceneHost {
		val back = object : OnBackPressedCallback(true) {
			override fun handleOnBackPressed() = userClosed()
		}
		private var surface: Surface? = null

		override fun surfaceReady(surface: Surface) {
			if (shown !== this) return
			this.surface?.let(content::detach)
			this.surface = surface
			content.attach(surface)
		}

		override fun surfaceGone(surface: Surface) {
			if (this.surface !== surface) return
			content.detach(surface)
			this.surface = null
		}

		override fun closed() = end(null)

		override fun failed(message: String) = end(message)

		/** The back button, the close button, or the player is gone. */
		fun userClosed() {
			if (shown !== this) return
			backend.close()
			end(null)
		}

		private fun end(error: String?) {
			if (shown !== this) return
			finish()
			emit("closed", mapOf("token" to token, "error" to error))
		}

		fun finish() {
			if (shown === this) shown = null
			back.remove()
			surface?.let(content::detach)
			surface = null
			content.release()
			controls.release()
		}
	}

	override fun onBackground() {
		(shown?.backend as? LookAroundBackend)?.pause()
	}

	override fun onForeground() {
		(shown?.backend as? LookAroundBackend)?.resume()
	}

	override fun onDestroy() {
		panels?.destroy()
		panels = null
		shown?.let {
			it.backend.destroy()
			it.finish()
		}
		headset?.let { if (it !== shown?.backend) it.destroy() }
	}
}
