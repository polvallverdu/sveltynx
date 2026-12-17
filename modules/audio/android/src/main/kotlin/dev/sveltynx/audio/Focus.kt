package dev.sveltynx.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Build

/**
 * Android gives the sound to one app at a time. This asks once for all players, as players that
 * each asked would stop each other.
 */
internal class Focus(context: Context) {
	private val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
	private var request: Any? = null
	private val stopped = mutableSetOf<AudioPlayer>()
	private val listener = AudioManager.OnAudioFocusChangeListener { change ->
		when (change) {
			AudioManager.AUDIOFOCUS_GAIN -> {
				for (player in stopped) if (player in Audio.players.values) player.exo.play()
				stopped.clear()
			}
			// A call, or an app that talks for a moment. Ours goes on afterwards.
			AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> pauseAll(remember = true)
			// Another app plays. Ours does not come back by itself.
			AudioManager.AUDIOFOCUS_LOSS -> {
				pauseAll(remember = false)
				abandon()
			}
			// Android makes ours quieter by itself.
			else -> {}
		}
	}

	private fun pauseAll(remember: Boolean) {
		for (player in Audio.players.values) if (player.exo.isPlaying) {
			if (remember) stopped.add(player)
			player.exo.pause()
		}
	}

	fun update() {
		val mode = Audio.mode
		val gain = when (mode.interruption) {
			"mixWithOthers" -> null
			"duckOthers" -> AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
			else -> AudioManager.AUDIOFOCUS_GAIN
		}
		if (gain == null || Audio.players.values.none { it.exo.isPlaying }) {
			// While a call has it, the players wait to play on.
			if (gain == null || stopped.isEmpty()) abandon()
			return
		}
		if (request != null) return
		val usage = if (mode.earpiece) AudioAttributes.USAGE_VOICE_COMMUNICATION else AudioAttributes.USAGE_MEDIA
		if (Build.VERSION.SDK_INT >= 26) {
			val made = AudioFocusRequest.Builder(gain)
				.setAudioAttributes(AudioAttributes.Builder().setUsage(usage).build())
				.setOnAudioFocusChangeListener(listener)
				.build()
			manager.requestAudioFocus(made)
			request = made
		} else {
			@Suppress("DEPRECATION")
			manager.requestAudioFocus(listener, AudioManager.STREAM_MUSIC, gain)
			request = listener
		}
	}

	fun abandon() {
		stopped.clear()
		val held = request ?: return
		if (Build.VERSION.SDK_INT >= 26) manager.abandonAudioFocusRequest(held as AudioFocusRequest)
		else @Suppress("DEPRECATION") manager.abandonAudioFocus(listener)
		request = null
	}
}
