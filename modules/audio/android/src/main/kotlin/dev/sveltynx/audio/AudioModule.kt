package dev.sveltynx.audio

import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import android.Manifest.permission.RECORD_AUDIO
import android.content.pm.PackageManager
import android.net.Uri
import dev.sveltynx.Args
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import kotlinx.coroutines.Dispatchers

/** What JavaScript can do with the players of [Audio]. All of it runs on the main thread. */
class AudioModule : Module() {
	/** Recorders belong to their page, and stop with it. */
	private val recorders = mutableMapOf<String, AudioRecorder>()

	init {
		Audio.attach(this)

		function("create") { args ->
			val id = Audio.nextId()
			val options = args.options(1)
			val interval = options.longOrNull("updateInterval") ?: 500
			val player = AudioPlayer(id, context, interval.coerceAtLeast(50), this)
			Audio.players[id] = player
			player.apply(Audio.mode)
			loop(player, options.stringOrNull("loop"))
			player.replace(sources(args.list(0)))
			id
		}
		function("status") { args -> player(args).status() }
		function("play") { args ->
			if (Audio.active) player(args).play()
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
			loop(player, values["loop"]?.let { if (it is Boolean) (if (it) "single" else "none") else it as? String })
			values.doubleOrNull("rate")?.let { player.exo.playbackParameters = PlaybackParameters(it.toFloat()) }
			player.update()
			null
		}
		function("replace") { args -> player(args).replace(sources(args.list(1))) }
		function("add") { args -> player(args).add(source(args.options(1)), args.intOrNull(2)) }
		function("removeAt") { args -> player(args).removeAt(args.int(1)) }
		function("skipTo") { args -> player(args).skipTo(args.int(1)) }
		function("next") { args -> player(args).exo.seekToNextMediaItem() }
		function("previous") { args -> player(args).exo.seekToPreviousMediaItem() }
		function("remove") { args -> Audio.remove(args.string(0)) }
		function("lockScreen") { args ->
			val player = player(args)
			if (!args.boolean(1)) {
				if (Background.player === player) Background.hide()
				return@function null
			}
			player.metadata = metadata(args.options(2))
			val options = args.options(3)
			Background.show(context, player, options.booleanOrNull("showSeekForward") ?: false, options.booleanOrNull("showSeekBackward") ?: false)
			null
		}
		function("lockScreenMetadata") { args ->
			player(args).metadata = metadata(args.options(1))
			null
		}
		// The player on the lock screen, which may have outlived its page.
		function("active") {
			val player = Background.player ?: return@function null
			player.owner = this
			player.id
		}
		asyncFunction("setAudioMode", Dispatchers.Main) { args ->
			val values = args.options(0)
			val interruption = values.stringOrNull("interruptionModeAndroid")
				?: values.stringOrNull("interruptionMode")
				?: Audio.mode.interruption
			if (interruption !in Audio.INTERRUPTION_MODES) {
				throw ModuleError("ERR_INVALID_ARGUMENT", "There is no interruption mode \"$interruption\"")
			}
			val background = values.booleanOrNull("shouldPlayInBackground") ?: Audio.mode.background
			if (background && !Background.ENABLED) {
				throw ModuleError(
					"ERR_BACKGROUND_PLAYBACK",
					"To play in the background, set media: { backgroundPlayback: true } in sveltynx.config.js, and build the app again",
				)
			}
			Audio.mode = Audio.Mode(
				interruption = interruption,
				earpiece = values.booleanOrNull("shouldRouteThroughEarpiece") ?: Audio.mode.earpiece,
				background = background,
			)
			for (player in Audio.players.values) player.apply(Audio.mode)
			Audio.focus(context).update()
			null
		}
		asyncFunction("setActive", Dispatchers.Main) { args ->
			Audio.active = args.boolean(0)
			if (!Audio.active) for (player in Audio.players.values) player.exo.pause()
			null
		}

		asyncFunction("getRecordingPermissions") {
			canRecord()
			permissions(RECORD_AUDIO)
		}
		asyncFunction("requestRecordingPermissions") {
			canRecord()
			requestPermissions(RECORD_AUDIO)
		}
		function("recorderCreate") { args ->
			canRecord()
			val id = "r${Audio.nextId()}"
			recorders[id] = AudioRecorder(id, context, args.options(0)) { event, data -> emit(event, data) }
			id
		}
		asyncFunction("recorderPrepare", Dispatchers.Main) { args ->
			needPermission()
			recorder(args).prepare(if (args.size > 1 && args[1] != null) args.options(1) else null)
			null
		}
		function("recorderRecord") { args ->
			needPermission()
			recorder(args).record(args.doubleOrNull(1))
			null
		}
		function("recorderPause") { args -> recorder(args).pause() }
		asyncFunction("recorderStop", Dispatchers.Main) { args -> recorder(args).stop() }
		function("recorderStatus") { args -> recorder(args).status() }
		function("recorderRelease") { args -> recorders.remove(args.string(0))?.release() }
	}

	private fun recorder(args: Args) = recorders[args.string(0)]
		?: throw ModuleError("ERR_RECORDER_RELEASED", "This audio recorder was released")

	/** The app asks for the microphone only with `media: { recording: true }`. */
	private fun canRecord() {
		val info = context.packageManager.getPackageInfo(context.packageName, PackageManager.GET_PERMISSIONS)
		if (info.requestedPermissions?.contains(RECORD_AUDIO) != true) {
			throw ModuleError(
				"ERR_RECORDING",
				"To record, set media: { recording: true } in sveltynx.config.js, and build the app again",
			)
		}
	}

	private fun needPermission() {
		canRecord()
		if (permissions(RECORD_AUDIO)["granted"] != true) {
			throw ModuleError("ERR_RECORDING_PERMISSION", "The app has no permission to record the microphone")
		}
	}

	private fun player(args: Args) = Audio.players[args.string(0)]
		?: throw ModuleError("ERR_PLAYER_REMOVED", "This audio player was removed")

	private fun source(options: Options) = Source(
		options.string("uri"),
		options.options("headers").let { headers -> headers.keys.associateWith { headers.string(it) } },
	)

	private fun sources(list: Args) = (0 until list.size).map { source(list.options(it)) }

	private fun loop(player: AudioPlayer, mode: String?) {
		player.exo.repeatMode = when (mode ?: return) {
			"none" -> Player.REPEAT_MODE_OFF
			"single" -> Player.REPEAT_MODE_ONE
			"all" -> Player.REPEAT_MODE_ALL
			else -> throw ModuleError("ERR_INVALID_ARGUMENT", "There is no loop \"$mode\"")
		}
	}

	private fun metadata(options: Options): MediaMetadata = MediaMetadata.Builder()
		.setTitle(options.stringOrNull("title"))
		.setArtist(options.stringOrNull("artist"))
		.setAlbumTitle(options.stringOrNull("albumTitle"))
		.setArtworkUri(options.stringOrNull("artworkUrl")?.let(Uri::parse))
		.build()

	override fun onObserve(event: String, observed: Boolean) {
		if (event.startsWith("status:")) Audio.players[event.removePrefix("status:")]?.observed = observed
		if (event.startsWith("recorder:")) recorders[event.removePrefix("recorder:")]?.observed = observed
	}

	override fun onBackground() {
		// Recording in the background is not built yet.
		for (recorder in recorders.values) recorder.pause()
		if (Audio.mode.background) return
		for (player in Audio.players.values) player.exo.pause()
	}

	override fun onDestroy() {
		for (recorder in recorders.values) recorder.release()
		recorders.clear()
		Audio.pageGone(this)
	}
}
