package dev.sveltynx.video

import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.util.Rational
import android.view.LayoutInflater
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.annotation.OptIn
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.util.Consumer
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.fragment.app.FragmentActivity
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.PlayerView

/**
 * Full screen and picture in picture are one thing on Android: the picture moves out of the page to
 * a view over the whole activity, and back. Picture in picture then shrinks the activity, so the
 * view is all that shows. The player moves between views without stopping.
 */
@OptIn(UnstableApi::class)
internal class Overlay(private val activity: FragmentActivity) {
	/** The element whose picture is here now. */
	private var element: VideoElement? = null
	private var view: PlayerView? = null
	private var isFullscreen = false
	private var isPictureInPicture = false
	/** The element that starts picture in picture when the user leaves the app. */
	var automatic: VideoElement? = null
		set(value) {
			field = value
			updateParams()
		}

	private val back = object : OnBackPressedCallback(true) {
		override fun handleOnBackPressed() = exitFullscreen()
	}

	private val pictureInPicture = Consumer<PictureInPictureModeChangedInfo> { info ->
		if (info.isInPictureInPictureMode) {
			// The system started it, as the user left the app.
			if (element == null) automatic?.let { show(it, controls = false) }
			isPictureInPicture = element != null
			element?.send("pictureinpicturestart")
		} else if (isPictureInPicture) {
			isPictureInPicture = false
			val shown = element
			// Closed, or back to the app. Full screen stays if it was before.
			if (!isFullscreen) hide()
			shown?.send("pictureinpicturestop")
		}
	}

	init {
		activity.addOnPictureInPictureModeChangedListener(pictureInPicture)
	}

	val isSupported: Boolean
		get() = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
			activity.packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)

	fun enterFullscreen(target: VideoElement) {
		if (isFullscreen && element === target) return
		show(target, controls = true)
		isFullscreen = true
		back.remove()
		// The last callback goes first, before the page's own.
		activity.onBackPressedDispatcher.addCallback(back)
		bars(false)
		target.send("fullscreenenter")
	}

	fun exitFullscreen() {
		if (!isFullscreen) return
		val shown = element
		isFullscreen = false
		back.remove()
		bars(true)
		if (!isPictureInPicture) hide()
		shown?.send("fullscreenexit")
	}

	fun startPictureInPicture(target: VideoElement) {
		if (!isSupported) throw dev.sveltynx.ModuleError("ERR_PIP_UNSUPPORTED", "This phone has no picture in picture")
		if (element !== target) show(target, controls = false)
		view?.useController = false
		activity.enterPictureInPictureMode(params())
	}

	fun stopPictureInPicture() {
		// Android has no way back from the app; the user taps the window. Going on full screen ends it.
		if (isPictureInPicture) activity.moveTaskToBack(false)
	}

	/** The element is gone: its picture is too. */
	fun forget(target: VideoElement) {
		if (automatic === target) automatic = null
		if (element !== target) return
		if (isFullscreen) exitFullscreen()
		hide()
	}

	private fun show(target: VideoElement, controls: Boolean) {
		val player = target.player ?: throw dev.sveltynx.ModuleError("ERR_VIDEO_NO_PLAYER", "The view has no player")
		if (element != null && element !== target) hide()
		val shown = view ?: (
			LayoutInflater.from(activity).inflate(R.layout.sveltynx_video_surface, null) as PlayerView
			).also {
			it.setBackgroundColor(Color.BLACK)
			it.setShowSubtitleButton(true)
			it.setFullscreenButtonClickListener { _ -> exitFullscreen() }
			(activity.findViewById<ViewGroup>(android.R.id.content)).addView(
				it,
				FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT),
			)
			view = it
		}
		shown.useController = controls
		shown.setFullscreenButtonState(true)
		shown.resizeMode = target.view.resizeMode
		element = target
		target.isAway = true
		player.show(shown)
	}

	private fun hide() {
		val shown = view ?: return
		val target = element
		view = null
		element = null
		target?.isAway = false
		val player = target?.player
		if (player != null && player.view === shown) player.show(target.view) else shown.player = null
		(shown.parent as? ViewGroup)?.removeView(shown)
	}

	private fun bars(shown: Boolean) {
		val window = activity.window
		val controller = WindowCompat.getInsetsController(window, window.decorView)
		if (shown) controller.show(WindowInsetsCompat.Type.systemBars())
		else {
			controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
			controller.hide(WindowInsetsCompat.Type.systemBars())
		}
	}

	private fun params(): PictureInPictureParams {
		val builder = PictureInPictureParams.Builder()
		val size = (element ?: automatic)?.player?.exo?.videoSize
		if (size != null && size.width > 0 && size.height > 0) {
			// Android takes ratios from 1:2.39 to 2.39:1 only.
			val ratio = (size.width.toFloat() / size.height).coerceIn(0.42f, 2.39f)
			builder.setAspectRatio(Rational((ratio * 1000).toInt(), 1000))
		}
		if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setAutoEnterEnabled(automatic != null)
		return builder.build()
	}

	private fun updateParams() {
		if (isSupported) activity.setPictureInPictureParams(params())
	}

	fun close() {
		activity.removeOnPictureInPictureModeChangedListener(pictureInPicture)
		if (isFullscreen) exitFullscreen()
		hide()
		automatic = null
	}
}
