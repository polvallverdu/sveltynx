package dev.sveltynx.video

import android.content.Context
import android.graphics.Outline
import android.view.KeyEvent
import android.view.View
import android.view.ViewOutlineProvider
import android.view.LayoutInflater
import android.view.TextureView
import androidx.annotation.OptIn
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.lynx.tasm.behavior.LynxContext
import com.lynx.tasm.behavior.LynxProp
import dev.sveltynx.Element
import dev.sveltynx.showFocusRing

/**
 * The phone's half of `<VideoView>`, drawn as a part of the page: it clips, moves and fades with
 * it. [VideoSurfaceElement] is the other kind.
 */
@OptIn(UnstableApi::class)
open class VideoElement(context: LynxContext) : Element<PlayerView>(context) {
	/** Not a field, which would not be there yet when Lynx makes the view. */
	protected open fun surfaceLayout() = R.layout.sveltynx_video_texture

	private var key = 0
	internal var player: VideoPlayer? = null
		private set
	/** Full screen or picture in picture has its picture now. */
	internal var isAway = false
	private var startsAutomatically = false
	private val listener = object : Player.Listener {
		override fun onRenderedFirstFrame() = send("firstframerender")
	}

	override fun createView(context: Context): PlayerView {
		val view = LayoutInflater.from(context).inflate(surfaceLayout(), null) as PlayerView
		// An opaque texture turns dark while it fades.
		(view.videoSurfaceView as? TextureView)?.isOpaque = false
		// The speed and the sound are in the controls' menu already.
		view.setShowSubtitleButton(true)
		takeRemote(view)
		return view
	}

	@LynxProp(name = "player")
	fun setPlayer(key: Int) {
		this.key = key
	}

	@LynxProp(name = "content-fit")
	fun setContentFit(fit: String?) {
		view.resizeMode = when (fit) {
			"cover" -> AspectRatioFrameLayout.RESIZE_MODE_ZOOM
			"fill" -> AspectRatioFrameLayout.RESIZE_MODE_FILL
			else -> AspectRatioFrameLayout.RESIZE_MODE_FIT
		}
	}

	@LynxProp(name = "native-controls")
	fun setNativeControls(shown: Boolean) {
		view.useController = shown
	}

	@LynxProp(name = "starts-picture-in-picture-automatically")
	fun setStartsAutomatically(starts: Boolean) {
		startsAutomatically = starts
	}

	private val video get() = module<VideoModule>("Video")

	fun enterFullscreen() = video.overlay.enterFullscreen(this)

	fun exitFullscreen() = video.overlay.exitFullscreen()

	fun startPictureInPicture() = video.overlay.startPictureInPicture(this)

	fun stopPictureInPicture() = video.overlay.stopPictureInPicture()

	override fun onPropsUpdated() {
		super.onPropsUpdated()
		val overlay = video.overlay
		if (startsAutomatically) overlay.automatic = this
		else if (overlay.automatic === this) overlay.automatic = null
		val next = video.player(key)
		if (next === player && (next == null || next.view === view || isAway)) return
		player?.let {
			it.exo.removeListener(listener)
			it.hide(view)
		}
		player = next
		next?.exo?.addListener(listener)
		next?.show(view)
	}

	/** The rounded corners of the page clip the picture, which Lynx draws only behind it. */
	private var corner = 0f
	private val outline = object : ViewOutlineProvider() {
		override fun getOutline(target: View, outline: Outline) {
			outline.setRoundRect(0, 0, target.width, target.height, corner)
		}
	}

	override fun layout() {
		super.layout()
		val radius = lynxBackground?.borderRadius?.takeIf { it.hasRoundedBorders() }
		// An outline has one radius, so corners that differ get the largest.
		corner = radius?.let {
			it.updateSize(width.toFloat(), height.toFloat())
			it.array.maxOrNull()
		} ?: 0f
		view.outlineProvider = if (corner > 0) outline else ViewOutlineProvider.BACKGROUND
		view.clipToOutline = corner > 0
		view.invalidateOutline()
	}

	override fun destroy() {
		video.overlay.forget(this)
		player?.let {
			it.exo.removeListener(listener)
			it.hide(view)
		}
		player = null
		super.destroy()
	}
}

/**
 * A TV's remote reaches the player. With its controls, Media3 opens them on the first key and the remote
 * moves through them. Without, select plays and pauses. A ring shows that it has the focus.
 */
@OptIn(UnstableApi::class)
private fun takeRemote(view: PlayerView) {
	view.isFocusable = true
	view.showFocusRing()
	view.setOnKeyListener { _, code, event ->
		val isPress = code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER
		if (!isPress || view.useController) return@setOnKeyListener false
		val exo = view.player ?: return@setOnKeyListener false
		if (event.action == KeyEvent.ACTION_UP) {
			if (exo.isPlaying) exo.pause() else exo.play()
		}
		true
	}
}

/** A `<VideoView>` on a layer of its own, which the system draws: better for battery, HDR and DRM. */
class VideoSurfaceElement(context: LynxContext) : VideoElement(context) {
	override fun surfaceLayout() = R.layout.sveltynx_video_surface
}
