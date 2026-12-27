package dev.sveltynx.video

import android.view.KeyEvent
import androidx.media3.common.C
import androidx.media3.common.Player
import kotlinx.coroutines.Dispatchers
import dev.sveltynx.Module

/** The players of one page. They end with it. */
class VideoModule : Module() {
	private val players = mutableMapOf<Int, VideoPlayer>()
	private var count = 0

	/** Full screen and picture in picture, of the page's activity. */
	internal val overlay: Overlay get() = made ?: Overlay(activity).also { made = it }
	private var made: Overlay? = null

	/** The player that `<VideoView>` names, if JavaScript still holds it. */
	internal fun player(key: Int): VideoPlayer? = players[key]

	init {
		sharedClass<VideoPlayer>("VideoPlayer") {
			constructor { args ->
				val player = VideoPlayer(context, ++count)
				players[player.key] = player
				player.onGone = { players.remove(player.key) }
				if (args.size > 0) player.replace(args.optionsOrNullSource(0))
				player
			}
			function("play") { player, _ -> player.play() }
			function("pause") { player, _ -> player.pause() }
			function("replace") { player, args -> player.replace(args.optionsOrNullSource(0)) }
			function("seekBy") { player, args -> player.currentTime += args.double(0) }
			function("replay") { player, _ ->
				player.currentTime = 0.0
				player.play()
			}
			property("key", { it.key })
			property("state", { it.state() })
			property("currentTime", { it.currentTime }) { player, args -> player.currentTime = args.double(0) }
			property("duration", { it.duration })
			property("playing", { it.exo.isPlaying })
			property("volume", { it.volume.toDouble() }) { player, args -> player.volume = args.double(0).toFloat() }
			property("muted", { it.muted }) { player, args -> player.muted = args.boolean(0) }
			property("loop", { it.loop }) { player, args -> player.loop = args.boolean(0) }
			property("playbackRate", { it.playbackRate.toDouble() }) { player, args ->
				player.playbackRate = args.double(0).toFloat()
			}
			property("preservesPitch", { it.preservesPitch }) { player, args -> player.preservesPitch = args.boolean(0) }
			property("staysActiveInBackground", { it.staysActiveInBackground }) { player, args ->
				player.staysActiveInBackground = args.boolean(0)
			}
			property("timeUpdateEventInterval", { it.timeUpdateInterval }) { player, args ->
				player.timeUpdateInterval = args.double(0)
			}
			property("subtitleTrack", { it.subtitleTrack }) { player, args ->
				player.select(C.TRACK_TYPE_TEXT, args.optionsOrNull(0)?.stringOrNull("id"))
			}
			property("audioTrack", { it.audioTrack }) { player, args ->
				player.select(C.TRACK_TYPE_AUDIO, args.optionsOrNull(0)?.stringOrNull("id"))
			}
			property("preferredVideoTrack", { it.preferredVideoTrack }) { player, args ->
				player.select(C.TRACK_TYPE_VIDEO, args.optionsOrNull(0)?.stringOrNull("id"))
			}
			property("maxResolution", { it.maxResolution?.let { (width, height) -> mapOf("width" to width, "height" to height) } }) { player, args ->
				player.maxResolution = args.optionsOrNull(0)?.let { it.int("width") to it.int("height") }
			}
		}
	}

	init {
		function("isPictureInPictureSupported") { overlay.isSupported }
		function("cacheSize") { VideoCache.bytes }
		asyncFunction("clearCache") { VideoCache.clear(context) }
		asyncFunction("setCacheSize") { args -> VideoCache.resize(args.long(0)) }
		for (name in listOf("enterFullscreen", "exitFullscreen", "startPictureInPicture", "stopPictureInPicture")) {
			asyncFunction(name, on = Dispatchers.Main) { args ->
				val target = element<VideoElement>(args.int(0))
				when (name) {
					"enterFullscreen" -> target.enterFullscreen()
					"exitFullscreen" -> target.exitFullscreen()
					"startPictureInPicture" -> target.startPictureInPicture()
					else -> target.stopPictureInPicture()
				}
			}
		}
	}

	override fun onDestroy() {
		made?.close()
		made = null
	}

	override fun onBackground() {
		for (player in players.values) if (!player.staysActiveInBackground && !player.isLent) player.pause()
	}

	/**
	 * Play, pause and seek of a TV's remote or a keyboard, where no player's controls have the focus.
	 * They go to the player that plays, or else to the last one that has something to play.
	 */
	override fun onKey(event: KeyEvent): Boolean {
		val key = event.keyCode
		if (key !in MEDIA_KEYS) return false
		val player = players.values.firstOrNull { it.exo.isPlaying }
			?: players.values.lastOrNull { it.exo.playbackState != Player.STATE_IDLE }
			?: return false
		if (event.action != KeyEvent.ACTION_DOWN) return true
		when (key) {
			KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK ->
				if (player.exo.isPlaying) player.pause() else player.play()
			KeyEvent.KEYCODE_MEDIA_PLAY -> player.play()
			KeyEvent.KEYCODE_MEDIA_PAUSE, KeyEvent.KEYCODE_MEDIA_STOP -> player.pause()
			KeyEvent.KEYCODE_MEDIA_FAST_FORWARD, KeyEvent.KEYCODE_MEDIA_SKIP_FORWARD -> player.currentTime += SEEK
			else -> player.currentTime = maxOf(0.0, player.currentTime - SEEK)
		}
		return true
	}

	private companion object {
		/** Seconds, as far as Media3's own controls go. */
		const val SEEK = 10.0
		val MEDIA_KEYS = setOf(
			KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_HEADSETHOOK, KeyEvent.KEYCODE_MEDIA_PLAY,
			KeyEvent.KEYCODE_MEDIA_PAUSE, KeyEvent.KEYCODE_MEDIA_STOP, KeyEvent.KEYCODE_MEDIA_FAST_FORWARD,
			KeyEvent.KEYCODE_MEDIA_SKIP_FORWARD, KeyEvent.KEYCODE_MEDIA_REWIND, KeyEvent.KEYCODE_MEDIA_SKIP_BACKWARD,
		)
	}
}

private fun dev.sveltynx.Args.optionsOrNull(key: Int) = if (get(key) == null) null else options(key)

private fun dev.sveltynx.Args.optionsOrNullSource(key: Int) = optionsOrNull(key)?.let(Source::of)
