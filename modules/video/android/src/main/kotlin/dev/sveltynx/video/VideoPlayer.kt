package dev.sveltynx.video

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.Surface
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.exoplayer.DecoderReuseEvaluation
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.analytics.AnalyticsListener
import androidx.media3.exoplayer.hls.HlsManifest
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import dev.sveltynx.Options
import dev.sveltynx.SharedObject

/** What to play: an address, the headers for it, and what kind of stream it is. */
internal data class Source(
	val uri: String,
	val headers: Map<String, String>,
	val contentType: String,
	val useCaching: Boolean,
	val subtitles: List<Subtitles>,
	val drm: Drm?,
) {
	data class Subtitles(val uri: String, val language: String, val label: String?)

	data class Drm(val type: String, val licenseServer: String, val headers: Map<String, String>, val multiKey: Boolean)

	companion object {
		fun of(options: Options): Source? {
			val uri = options.stringOrNull("uri") ?: return null
			val headers = options.options("headers").let { all -> all.keys.associateWith { all.string(it) } }
			val list = options.listOrNull("subtitles")
			val subtitles = (0 until (list?.size ?: 0)).map { i ->
				val item = list!!.options(i)
				Subtitles(item.string("uri"), item.string("language"), item.stringOrNull("label"))
			}
			val drm = if (options.keys.contains("drm") && options["drm"] != null) options.options("drm") else null
			return Source(
				uri,
				headers,
				options.stringOrNull("contentType") ?: "auto",
				// A protected film is not kept.
				(options.booleanOrNull("useCaching") ?: false) && drm == null,
				subtitles,
				drm?.let {
					val type = it.string("type")
					if (type !in setOf("widevine", "playready", "clearkey")) {
						throw dev.sveltynx.ModuleError("ERR_DRM_UNSUPPORTED", "Android does not play $type films")
					}
					val drmHeaders = it.options("headers").let { all -> all.keys.associateWith { key -> all.string(key) } }
					Drm(type, it.string("licenseServer"), drmHeaders, it.booleanOrNull("multiKey") ?: false)
				},
			)
		}
	}
}

/** A track of subtitles or of sound, as JavaScript knows it. */
private fun Tracks.Group.describe(index: Int): Map<String, Any?> {
	val format = getTrackFormat(index)
	return mapOf("id" to "${mediaTrackGroup.id}:$index", "language" to format.language, "label" to format.label)
}

private fun known(value: Int) = value.takeIf { it != Format.NO_VALUE }

/** Whether two formats are one quality. Media3 gives no id to the picture of a stream that has the sound with it. */
@OptIn(UnstableApi::class)
private fun Format.isQuality(other: Format) = width == other.width && height == other.height && peakBitrate == other.peakBitrate &&
	(id == null || other.id == null || id == other.id)

/** One of the qualities of the film, as JavaScript knows it. */
@OptIn(UnstableApi::class)
private fun Tracks.Group.describeVideo(index: Int, manifest: HlsManifest?): Map<String, Any?> {
	val format = getTrackFormat(index)
	return mapOf(
		"id" to "${mediaTrackGroup.id}:$index",
		"url" to manifest?.multivariantPlaylist?.variants?.firstOrNull { it.format.isQuality(format) }?.url?.toString(),
		"size" to mapOf("width" to (known(format.width) ?: 0), "height" to (known(format.height) ?: 0)),
		"mimeType" to (format.sampleMimeType ?: MimeTypes.getVideoMediaMimeType(format.codecs)),
		"isSupported" to isTrackSupported(index),
		"averageBitrate" to known(format.averageBitrate),
		"peakBitrate" to known(format.peakBitrate),
		"bitrate" to known(format.bitrate),
		"frameRate" to format.frameRate.takeIf { it > 0 }?.toDouble(),
		"videoRange" to when (format.colorInfo?.colorTransfer) {
			C.COLOR_TRANSFER_HLG -> "hlg"
			C.COLOR_TRANSFER_ST2084 -> "pq"
			else -> "sdr"
		},
	)
}

/**
 * A player of Media3 that JavaScript holds. A `<VideoView>` shows it by its [key]; it ends with its
 * page, or before with `release()`. Everything here runs on the main thread.
 */
@OptIn(UnstableApi::class)
class VideoPlayer internal constructor(
	private val context: Context,
	/** What `<VideoView>` finds it by. */
	val key: Int,
) : SharedObject(), Player.Listener {
	val exo: ExoPlayer = ExoPlayer.Builder(context)
		.setHandleAudioBecomingNoisy(true)
		.setAudioAttributes(
			AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(),
			true,
		)
		.build()
		.also {
			it.addListener(this)
			it.addAnalyticsListener(object : AnalyticsListener {
				override fun onVideoInputFormatChanged(time: AnalyticsListener.EventTime, format: Format, reuse: DecoderReuseEvaluation?) =
					qualityChanged()
			})
		}

	/** The view that shows it. One at a time, as one picture comes out of a player. */
	internal var view: PlayerView? = null
		private set
	internal var source: Source? = null
		private set
	private var error: String? = null
	private var status = "idle"
	private var isLoadTold = false

	var volume = 1f
		set(value) {
			val old = field
			field = value.coerceIn(0f, 1f)
			exo.volume = if (muted) 0f else field
			if (old != field) emit("volumeChange", mapOf("volume" to field.toDouble(), "oldVolume" to old.toDouble()))
			changed()
		}
	var muted = false
		set(value) {
			val old = field
			field = value
			exo.volume = if (value) 0f else volume
			if (old != value) emit("mutedChange", mapOf("muted" to value, "oldMuted" to old))
			changed()
		}
	var playbackRate: Float
		get() = exo.playbackParameters.speed
		set(value) {
			val rate = value.coerceIn(0.1f, 16f)
			exo.playbackParameters = PlaybackParameters(rate, if (preservesPitch) 1f else rate)
		}
	var preservesPitch = true
		set(value) {
			field = value
			playbackRate = playbackRate
		}
	var loop: Boolean
		get() = exo.repeatMode == Player.REPEAT_MODE_ONE
		set(value) {
			exo.repeatMode = if (value) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
			changed()
		}
	/** Plays on in the background. Otherwise it pauses when the app leaves the screen. */
	var staysActiveInBackground = false
	/** How often `timeUpdate` comes, in seconds. 0 for never. */
	var timeUpdateInterval = 0.0
		set(value) {
			field = value.coerceAtLeast(0.0)
			tick()
		}

	private val handler = Handler(Looper.getMainLooper())
	private val ticker = Runnable { tick() }
	private var lastTimeUpdate = 0L
	/** Whether a component reads its values, which then come with `state`. */
	private var isWatched = false

	internal fun replace(next: Source?) {
		val old = source
		if (old?.useCaching == true) VideoCache.users--
		if (next?.useCaching == true) VideoCache.users++
		source = next
		error = null
		isLoadTold = false
		shownEnd = null
		// A quality is one of the old film's.
		select(C.TRACK_TYPE_VIDEO, null)
		if (next == null) exo.clearMediaItems()
		else {
			val http = DefaultHttpDataSource.Factory()
				.setAllowCrossProtocolRedirects(true)
				.setDefaultRequestProperties(next.headers)
			val item = MediaItem.Builder().setUri(Uri.parse(next.uri))
			item.setSubtitleConfigurations(
				next.subtitles.map {
					MediaItem.SubtitleConfiguration.Builder(Uri.parse(it.uri))
						.setMimeType(if (it.uri.substringBefore('?').endsWith(".srt")) MimeTypes.APPLICATION_SUBRIP else MimeTypes.TEXT_VTT)
						.setLanguage(it.language)
						.setLabel(it.label)
						.build()
				},
			)
			next.drm?.let { drm ->
				val scheme = when (drm.type) {
					"widevine" -> C.WIDEVINE_UUID
					"playready" -> C.PLAYREADY_UUID
					"clearkey" -> C.CLEARKEY_UUID
					else -> C.CLEARKEY_UUID
				}
				item.setDrmConfiguration(
					MediaItem.DrmConfiguration.Builder(scheme)
						.setLicenseUri(drm.licenseServer)
						.setLicenseRequestHeaders(drm.headers)
						.setMultiSession(drm.multiKey)
						.build(),
				)
			}
			when (next.contentType) {
				"hls" -> item.setMimeType(MimeTypes.APPLICATION_M3U8)
				"dash" -> item.setMimeType(MimeTypes.APPLICATION_MPD)
				"smoothStreaming" -> item.setMimeType(MimeTypes.APPLICATION_SS)
			}
			val upstream = DefaultDataSource.Factory(context, http)
			val data = if (!next.useCaching) upstream else CacheDataSource.Factory()
				.setCache(VideoCache.get(context))
				.setUpstreamDataSourceFactory(upstream)
				.setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
			exo.setMediaSource(DefaultMediaSourceFactory(data).createMediaSource(item.build()))
			exo.prepare()
		}
		emit("sourceChange", mapOf("source" to next?.let(::describe), "oldSource" to old?.let(::describe)))
		updateStatus()
	}

	private fun describe(source: Source) = mapOf("uri" to source.uri, "contentType" to source.contentType)

	fun play() {
		// At the end, play starts again, as in a browser.
		if (exo.playbackState == Player.STATE_ENDED) exo.seekTo(0)
		exo.play()
	}

	fun pause() = exo.pause()

	var currentTime: Double
		get() = if (shownEnd != null) duration else exo.currentPosition.coerceAtLeast(0) / 1000.0
		set(seconds) {
			exo.seekTo((seconds.coerceAtLeast(0.0) * 1000).toLong())
			changed()
		}

	val duration: Double get() = exo.duration.let { if (it == C.TIME_UNSET) 0.0 else it / 1000.0 }

	private fun tracks(type: Int) = exo.currentTracks.groups.filter { it.type == type }

	private fun available(type: Int) = tracks(type).flatMap { group -> (0 until group.length).map(group::describe) }

	private fun selected(type: Int): Map<String, Any?>? {
		if (exo.trackSelectionParameters.disabledTrackTypes.contains(type)) return null
		for (group in tracks(type)) for (i in 0 until group.length) if (group.isTrackSelected(i)) return group.describe(i)
		return null
	}

	/** Shows the track with this id. Null is no subtitles, or the sound Media3 picks. */
	fun select(type: Int, id: String?) {
		val parameters = exo.trackSelectionParameters.buildUpon().clearOverridesOfType(type)
		val group = id?.let { tracks(type).firstOrNull { group -> id.startsWith("${group.mediaTrackGroup.id}:") } }
		val index = id?.substringAfterLast(':')?.toIntOrNull()
		if (group != null && index != null && index < group.length) {
			parameters.setTrackTypeDisabled(type, false).setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, index))
		} else if (id == null) parameters.setTrackTypeDisabled(type, type == C.TRACK_TYPE_TEXT)
		exo.trackSelectionParameters = parameters.build()
	}

	val availableSubtitleTracks get() = available(C.TRACK_TYPE_TEXT)
	val subtitleTrack get() = selected(C.TRACK_TYPE_TEXT)
	val availableAudioTracks get() = available(C.TRACK_TYPE_AUDIO)
	val audioTrack get() = selected(C.TRACK_TYPE_AUDIO)

	private fun videoTracks() = tracks(C.TRACK_TYPE_VIDEO).flatMap { group -> (0 until group.length).map { group to it } }

	private fun describe(track: Pair<Tracks.Group, Int>) = track.first.describeVideo(track.second, exo.currentManifest as? HlsManifest)

	val availableVideoTracks get() = videoTracks().map(::describe)
	/**
	 * Of a stream that adapts, Media3 selects many, and the decoder says which it plays. Between two it
	 * plays none, which is still the old one for JavaScript.
	 */
	val videoTrack: Map<String, Any?>? get() {
		val playing = exo.videoFormat ?: return oldVideoTrack.takeIf { it in availableVideoTracks }
		return videoTracks().firstOrNull { (group, i) -> group.getTrackFormat(i).isQuality(playing) }?.let(::describe)
	}
	val preferredVideoTrack get() = videoTracks().firstOrNull { (group, i) ->
		exo.trackSelectionParameters.overrides[group.mediaTrackGroup]?.trackIndices?.contains(i) == true
	}?.let(::describe)

	/** The largest picture that Media3 picks by itself: width and height. */
	var maxResolution: Pair<Int, Int>? = null
		set(value) {
			field = value?.takeIf { it.first > 0 && it.second > 0 }
			val (width, height) = field ?: (Int.MAX_VALUE to Int.MAX_VALUE)
			exo.trackSelectionParameters = exo.trackSelectionParameters.buildUpon().setMaxVideoSize(width, height).build()
		}

	private var oldVideoTrack: Map<String, Any?>? = null

	private fun qualityChanged() {
		val track = videoTrack
		if (track == oldVideoTrack) return
		emit("videoTrackChange", mapOf("videoTrack" to track, "oldVideoTrack" to oldVideoTrack))
		oldVideoTrack = track
		changed()
	}

	/** All that a component can show, in one call. */
	fun state(): Map<String, Any?> = mapOf(
		"playing" to exo.isPlaying,
		"status" to status,
		"error" to error,
		"currentTime" to currentTime,
		"duration" to duration,
		"bufferedPosition" to exo.bufferedPosition / 1000.0,
		"isLive" to exo.isCurrentMediaItemLive,
		"loop" to loop,
		"muted" to muted,
		"volume" to volume.toDouble(),
		"playbackRate" to playbackRate.toDouble(),
		"availableSubtitleTracks" to availableSubtitleTracks,
		"subtitleTrack" to subtitleTrack,
		"availableAudioTracks" to availableAudioTracks,
		"audioTrack" to audioTrack,
		"availableVideoTracks" to availableVideoTracks,
		"videoTrack" to videoTrack,
		"preferredVideoTrack" to preferredVideoTrack,
	)

	/** Moves the picture to [target], from the view that had it. */
	internal fun show(target: PlayerView) {
		// While another package has the picture, the view gets it when it comes back.
		if (lent != null) {
			waiting = target
			return
		}
		val old = view
		if (old === target) return
		if (old != null) PlayerView.switchTargetView(exo, old, target) else target.player = exo
		view = target
		redraw()
	}

	/** A surface of another package that has the picture now, and the view that gets it back. */
	private var lent: Surface? = null
	private var waiting: PlayerView? = null

	/** Another package has the picture. It plays on while the app's activity is away, as the space may be another activity. */
	val isLent get() = lent != null

	/**
	 * Lends the picture to [surface], such as the immersive space of `@sveltynx/xr`. It plays on where
	 * it was, and the view that showed it is empty until [takeBack].
	 */
	fun lend(surface: Surface) {
		view?.let {
			it.player = null
			waiting = it
		}
		view = null
		lent = surface
		exo.setVideoSurface(surface)
		redraw()
	}

	/** Gives the picture back to the view that had it. */
	fun takeBack(surface: Surface) {
		if (lent !== surface) return
		exo.clearVideoSurface(surface)
		lent = null
		waiting?.let(::show)
		waiting = null
	}

	/** Draws the frame where it is again, on a surface that has just got the picture. */
	private fun redraw() {
		// A paused player draws nothing on a new surface until it has a frame again.
		if (!exo.isPlaying && exo.playbackState == Player.STATE_READY && shownEnd == null) exo.seekTo(exo.currentPosition)
		// At the end it has none, so it goes back to the last one. For JavaScript it is still at the end.
		if ((exo.playbackState == Player.STATE_ENDED || shownEnd != null) && exo.duration > 1) {
			// Media3 ignores a seek to where it is, so another view gets another millisecond.
			val place = exo.duration - if (shownEnd == exo.duration - 1) 2 else 1
			shownEnd = place
			exo.pause()
			exo.seekTo(place)
		}
	}

	/** Where the player is, in milliseconds, to show the last picture of a film that ended. */
	private var shownEnd: Long? = null

	/** Play starts again from there too, also by the button of the controls. */
	override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
		if (playWhenReady && shownEnd != null) exo.seekTo(0)
	}

	internal fun hide(target: PlayerView) {
		if (waiting === target) waiting = null
		if (view !== target) return
		target.player = null
		view = null
	}

	private fun changed() {
		if (isWatched) emit("state", state())
	}

	override fun onObserve(event: String, observed: Boolean) {
		if (event == "state") {
			isWatched = observed
			tick()
		}
	}

	/** While it plays, the time moves: `state` comes 4 times a second and `timeUpdate` as asked. */
	private fun tick() {
		handler.removeCallbacks(ticker)
		if (!exo.isPlaying || (!isWatched && timeUpdateInterval == 0.0)) return
		changed()
		val now = System.currentTimeMillis()
		if (timeUpdateInterval > 0 && now - lastTimeUpdate >= timeUpdateInterval * 1000 - 20) {
			lastTimeUpdate = now
			emit(
				"timeUpdate",
				mapOf(
					"currentTime" to currentTime,
					"bufferedPosition" to exo.bufferedPosition / 1000.0,
					"currentLiveTimestamp" to null,
					"currentOffsetFromLive" to null,
				),
			)
		}
		val every = if (isWatched) 250L else (timeUpdateInterval * 1000).toLong()
		handler.postDelayed(ticker, if (timeUpdateInterval > 0) minOf(every, (timeUpdateInterval * 1000).toLong()) else every)
	}

	private fun updateStatus() {
		val next = when {
			error != null -> "error"
			shownEnd != null -> "readyToPlay"
			exo.playbackState == Player.STATE_BUFFERING -> "loading"
			exo.playbackState == Player.STATE_READY || exo.playbackState == Player.STATE_ENDED -> "readyToPlay"
			source != null && exo.playbackState == Player.STATE_IDLE -> "loading"
			else -> "idle"
		}
		if (next != status) {
			val old = status
			status = next
			emit("statusChange", mapOf("status" to next, "oldStatus" to old, "error" to error?.let { mapOf("message" to it) }))
		}
		if (next == "readyToPlay" && !isLoadTold) {
			isLoadTold = true
			emit(
				"sourceLoad",
				mapOf(
					"videoSource" to source?.let(::describe),
					"duration" to duration,
					"availableVideoTracks" to availableVideoTracks,
					"availableSubtitleTracks" to availableSubtitleTracks,
					"availableAudioTracks" to availableAudioTracks,
				),
			)
		}
		changed()
	}

	override fun onIsPlayingChanged(isPlaying: Boolean) {
		emit("playingChange", mapOf("isPlaying" to isPlaying, "oldIsPlaying" to !isPlaying))
		tick()
		changed()
	}

	private var oldRate = 1f

	/** Also when somebody chooses the speed in the controls, which leave the pitch as it was. */
	override fun onPlaybackParametersChanged(parameters: PlaybackParameters) {
		val rate = parameters.speed
		val old = oldRate
		oldRate = rate
		if (old != rate) emit("playbackRateChange", mapOf("playbackRate" to rate.toDouble(), "oldPlaybackRate" to old.toDouble()))
		if (!preservesPitch && parameters.pitch != rate) playbackRate = rate
		changed()
	}

	override fun onPlaybackStateChanged(state: Int) {
		updateStatus()
		if (state == Player.STATE_ENDED) emit("playToEnd")
	}

	override fun onPositionDiscontinuity(old: Player.PositionInfo, new: Player.PositionInfo, reason: Int) {
		if (reason == Player.DISCONTINUITY_REASON_AUTO_TRANSITION) emit("playToEnd")
		if (new.positionMs != shownEnd) shownEnd = null
		changed()
	}

	private var oldSubtitles: List<Map<String, Any?>> = emptyList()
	private var oldSubtitle: Map<String, Any?>? = null

	override fun onTracksChanged(tracks: Tracks) {
		val subtitles = availableSubtitleTracks
		if (subtitles != oldSubtitles) {
			emit("availableSubtitleTracksChange", mapOf("availableSubtitleTracks" to subtitles, "oldAvailableSubtitleTracks" to oldSubtitles))
			oldSubtitles = subtitles
		}
		val subtitle = subtitleTrack
		if (subtitle != oldSubtitle) {
			emit("subtitleTrackChange", mapOf("subtitleTrack" to subtitle, "oldSubtitleTrack" to oldSubtitle))
			oldSubtitle = subtitle
		}
		qualityChanged()
		changed()
	}

	override fun onPlayerError(failure: PlaybackException) {
		error = "${failure.errorCodeName}: ${failure.message}"
		updateStatus()
	}

	/** The module forgets it. */
	internal var onGone: (() -> Unit)? = null

	/** Called once when it is released, before the player stops: by JavaScript, or as its page ends. */
	val onReleased = mutableListOf<() -> Unit>()

	override fun onRelease() {
		onGone?.invoke()
		onReleased.toList().forEach { it() }
		onReleased.clear()
		lent = null
		waiting = null
		if (source?.useCaching == true) VideoCache.users--
		source = null
		handler.removeCallbacks(ticker)
		view?.player = null
		view = null
		exo.release()
	}
}
