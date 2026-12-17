package dev.sveltynx.audio

import android.content.Context
import dev.sveltynx.ModuleError

/** The app does not play in the background, so it has no service and no lock screen. */
internal object Background {
	const val ENABLED = false
	val player: AudioPlayer? = null

	fun show(context: Context, player: AudioPlayer, seekForward: Boolean, seekBackward: Boolean): Nothing =
		throw ModuleError(
			"ERR_BACKGROUND_PLAYBACK",
			"The lock screen needs media: { backgroundPlayback: true } in sveltynx.config.js, and the app built again",
		)

	fun hide() {}

	fun started(context: Context) {}
}
