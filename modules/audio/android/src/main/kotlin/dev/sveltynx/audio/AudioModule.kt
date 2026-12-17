package dev.sveltynx.audio

import android.content.Context
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withTimeoutOrNull

/** Players of Media3. All of them live on the main thread, as JavaScript does. */
class AudioModule : Module() {
	private val players = mutableMapOf<String, AudioPlayer>()
	private var mode = Mode()
	private var active = true
	private val focus by lazy { Focus(context) }

	init {
		function("create") { args ->
			val id = args.string(0)
			if (id in players) throw ModuleError("ERR_PLAYER_EXISTS", "There is a player $id already")
			val interval = args.options(3).longOrNull("updateInterval") ?: 500
			players[id] = AudioPlayer(id, interval.coerceAtLeast(50)).also {
				it.apply(mode)
				it.replace(args.stringOrNull(1), headers(args, 2))
			}
			null
		}
		function("status") { args -> player(args).status() }
		function("play") { args ->
			if (active) player(args).exo.play()
			null
		}
		function("pause") { args -> player(args).exo.pause() }
		asyncFunction("seekTo", Dispatchers.Main) { args ->
			player(args).seekTo((args.double(1) * 1000).toLong())
			null
		}
		function("set") { args ->
			val player = player(args)
			val values = args.options(1)
			values.doubleOrNull("volume")?.let { player.volume = it.toFloat() }
			values.booleanOrNull("muted")?.let { player.muted = it }
			values.booleanOrNull("loop")?.let {
				player.exo.repeatMode = if (it) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
			}
			values.doubleOrNull("rate")?.let { player.exo.playbackParameters = PlaybackParameters(it.toFloat()) }
			player.update()
			null
		}
		function("replace") { args -> player(args).replace(args.stringOrNull(1), headers(args, 2)) }
		function("remove") { args ->
			players.remove(args.string(0))?.release()
			focus.update()
			null
		}
		asyncFunction("setAudioMode", Dispatchers.Main) { args ->
			val values = args.options(0)
			val interruption = values.stringOrNull("interruptionModeAndroid")
				?: values.stringOrNull("interruptionMode")
			mode = mode.copy(
				interruption = interruption ?: mode.interruption,
				earpiece = values.booleanOrNull("shouldRouteThroughEarpiece") ?: mode.earpiece,
			)
			if (mode.interruption !in INTERRUPTION_MODES) {
				throw ModuleError("ERR_INVALID_ARGUMENT", "There is no interruption mode \"${mode.interruption}\"")
			}
			if (values.booleanOrNull("shouldPlayInBackground") == true) {
				throw ModuleError(
					"ERR_UNSUPPORTED",
					"Playing in the background comes with the lock screen, in a later version of @sveltynx/audio",
				)
			}
			for (player in players.values) player.apply(mode)
			focus.update()
			null
		}
		asyncFunction("setActive", Dispatchers.Main) { args ->
			active = args.boolean(0)
			if (!active) for (player in players.values) player.exo.pause()
			null
		}
	}

	private fun player(args: Args) = players[args.string(0)]
		?: throw ModuleError("ERR_PLAYER_REMOVED", "This audio player was removed")

	private fun headers(args: Args, index: Int): Map<String, String> {
		val options = args.options(index)
		return options.keys.associateWith { options.string(it) }
	}

	override fun onObserve(event: String, observed: Boolean) {
		if (!event.startsWith("status:")) return
		players[event.removePrefix("status:")]?.let {
			it.observed = observed
			it.tick()
		}
	}

	// A player that has to play on when the app is in the background comes with the lock screen.
	override fun onBackground() {
		for (player in players.values) player.exo.pause()
	}

	override fun onDestroy() {
		for (player in players.values) player.release()
		players.clear()
		focus.abandon()
	}

	private data class Mode(val interruption: String = "doNotMix", val earpiece: Boolean = false)

	@OptIn(UnstableApi::class)
	private inner class AudioPlayer(val id: String, private val interval: Long) : Player.Listener {
		val exo: ExoPlayer = ExoPlayer.Builder(context)
			.setHandleAudioBecomingNoisy(true)
			.build()
			.also { it.addListener(this) }
		var observed = false
		var volume = 1f
			set(value) {
				field = value
				exo.volume = if (muted) 0f else value
			}
		var muted = false
			set(value) {
				field = value
				exo.volume = if (value) 0f else volume
			}
		private var error: String? = null
		private var finished = false
		private var seeking: CompletableDeferred<Unit>? = null
		private val handler = Handler(Looper.getMainLooper())
		private val ticker = Runnable { tick() }

		fun apply(mode: Mode) {
			val attributes = AudioAttributes.Builder()
				.setUsage(if (mode.earpiece) C.USAGE_VOICE_COMMUNICATION else C.USAGE_MEDIA)
				.setContentType(if (mode.earpiece) C.AUDIO_CONTENT_TYPE_SPEECH else C.AUDIO_CONTENT_TYPE_MUSIC)
				.build()
			// Focus asks for the sound, for all players at once.
			exo.setAudioAttributes(attributes, false)
		}

		fun replace(uri: String?, headers: Map<String, String>) {
			error = null
			if (uri == null) {
				exo.clearMediaItems()
				update()
				return
			}
			val http = DefaultHttpDataSource.Factory()
				.setAllowCrossProtocolRedirects(true)
				.setDefaultRequestProperties(headers)
			val source = DefaultMediaSourceFactory(DefaultDataSource.Factory(context, http))
				.createMediaSource(MediaItem.fromUri(Uri.parse(uri)))
			exo.setMediaSource(source)
			exo.prepare()
			update()
		}

		suspend fun seekTo(milliseconds: Long) {
			if (exo.currentMediaItem == null) return
			seeking?.complete(Unit)
			val done = CompletableDeferred<Unit>().also { seeking = it }
			exo.seekTo(milliseconds)
			if (exo.playbackState != Player.STATE_BUFFERING) done.complete(Unit)
			withTimeoutOrNull(10_000) { done.await() }
		}

		fun status(): Map<String, Any?> = mapOf(
			"id" to id,
			"currentTime" to exo.currentPosition.coerceAtLeast(0) / 1000.0,
			"duration" to exo.duration.let { if (it == C.TIME_UNSET) 0.0 else it / 1000.0 },
			"playing" to exo.isPlaying,
			"isLoaded" to (exo.playbackState == Player.STATE_READY || exo.playbackState == Player.STATE_ENDED),
			"isBuffering" to (exo.playbackState == Player.STATE_BUFFERING),
			"didJustFinish" to finished,
			"loop" to (exo.repeatMode == Player.REPEAT_MODE_ONE),
			"mute" to muted,
			"volume" to volume.toDouble(),
			"playbackRate" to exo.playbackParameters.speed.toDouble(),
			"error" to error,
		)

		/** Tells JavaScript, if somebody listens. */
		fun update() {
			if (observed) emit("status:$id", status())
		}

		/** The time moves while it plays, so it is told every [interval]. */
		fun tick() {
			handler.removeCallbacks(ticker)
			if (!observed || !exo.isPlaying) return
			update()
			handler.postDelayed(ticker, interval)
		}

		override fun onEvents(player: Player, events: Player.Events) {
			if (events.contains(Player.EVENT_PLAYBACK_STATE_CHANGED) && player.playbackState != Player.STATE_BUFFERING) {
				seeking?.complete(Unit)
			}
			if (events.contains(Player.EVENT_IS_PLAYING_CHANGED)) focus.update()
			if (events.contains(Player.EVENT_IS_PLAYING_CHANGED) && player.isPlaying) tick() else update()
		}

		override fun onPlaybackStateChanged(state: Int) {
			if (state != Player.STATE_ENDED) return
			finished = true
			update()
			finished = false
		}

		override fun onPositionDiscontinuity(old: Player.PositionInfo, new: Player.PositionInfo, reason: Int) {
			// A loop ends too.
			if (reason != Player.DISCONTINUITY_REASON_AUTO_TRANSITION) return
			finished = true
			update()
			finished = false
		}

		override fun onPlayerError(failure: PlaybackException) {
			error = "${failure.errorCodeName}: ${failure.message}"
		}

		fun release() {
			handler.removeCallbacks(ticker)
			seeking?.complete(Unit)
			exo.release()
		}
	}

	/**
	 * Android gives the sound to one app at a time. The module asks once for all its players, as
	 * players that each asked would stop each other.
	 */
	private inner class Focus(context: Context) {
		private val manager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
		private var request: Any? = null
		private val stopped = mutableSetOf<AudioPlayer>()
		private val listener = AudioManager.OnAudioFocusChangeListener { change ->
			when (change) {
				AudioManager.AUDIOFOCUS_GAIN -> {
					for (player in stopped) if (player in players.values) player.exo.play()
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
			for (player in players.values) if (player.exo.isPlaying) {
				if (remember) stopped.add(player)
				player.exo.pause()
			}
		}

		fun update() {
			val gain = when (mode.interruption) {
				"mixWithOthers" -> null
				"duckOthers" -> AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
				else -> AudioManager.AUDIOFOCUS_GAIN
			}
			val wanted = gain != null && players.values.any { it.exo.isPlaying }
			if (!wanted) {
				// A pause by the user ends the wait for the sound to come back.
				if (stopped.isEmpty()) abandon()
				return
			}
			if (request != null) return
			val usage = if (mode.earpiece) android.media.AudioAttributes.USAGE_VOICE_COMMUNICATION
			else android.media.AudioAttributes.USAGE_MEDIA
			if (Build.VERSION.SDK_INT >= 26) {
				val made = AudioFocusRequest.Builder(gain!!)
					.setAudioAttributes(android.media.AudioAttributes.Builder().setUsage(usage).build())
					.setOnAudioFocusChangeListener(listener)
					.build()
				manager.requestAudioFocus(made)
				request = made
			} else {
				@Suppress("DEPRECATION")
				manager.requestAudioFocus(listener, AudioManager.STREAM_MUSIC, gain!!)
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

	companion object {
		private val INTERRUPTION_MODES = setOf("mixWithOthers", "doNotMix", "doNotMixPersistent", "duckOthers")
	}
}
