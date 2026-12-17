package dev.sveltynx.audio

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.exoplayer.source.MediaSource
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.withTimeoutOrNull

/** One source: an address and the headers that go with it. */
internal data class Source(val uri: String, val headers: Map<String, String>)

/** A player of Media3, with one sound or a list of them. */
@OptIn(UnstableApi::class)
internal class AudioPlayer(
	val id: String,
	private val context: Context,
	private val interval: Long,
	/** The page that made it, or that took it back. It ends with it. */
	var owner: AudioModule?,
) : Player.Listener {
	val exo: ExoPlayer = ExoPlayer.Builder(context)
		.setHandleAudioBecomingNoisy(true)
		.build()
		.also { it.addListener(this) }
	var observed = false
		set(value) {
			field = value
			tick()
		}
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

	/** What the lock screen shows. The same for every sound of a list. */
	var metadata: MediaMetadata? = null
		set(value) {
			field = value
			showMetadata()
		}
	private var error: String? = null
	private var finished = false
	private var seeking: CompletableDeferred<Unit>? = null
	private val handler = Handler(Looper.getMainLooper())
	private val ticker = Runnable { tick() }

	fun apply(mode: Audio.Mode) {
		val attributes = AudioAttributes.Builder()
			.setUsage(if (mode.earpiece) C.USAGE_VOICE_COMMUNICATION else C.USAGE_MEDIA)
			.setContentType(if (mode.earpiece) C.AUDIO_CONTENT_TYPE_SPEECH else C.AUDIO_CONTENT_TYPE_MUSIC)
			.build()
		// Focus asks for the sound, for all players at once.
		exo.setAudioAttributes(attributes, false)
	}

	private fun mediaSource(source: Source): MediaSource {
		val http = DefaultHttpDataSource.Factory()
			.setAllowCrossProtocolRedirects(true)
			.setDefaultRequestProperties(source.headers)
		val item = MediaItem.Builder().setUri(Uri.parse(source.uri))
		metadata?.let(item::setMediaMetadata)
		return DefaultMediaSourceFactory(DefaultDataSource.Factory(context, http)).createMediaSource(item.build())
	}

	/** One sound, or none, in place of all. */
	fun replace(sources: List<Source>) {
		error = null
		if (sources.isEmpty()) exo.clearMediaItems()
		else {
			exo.setMediaSources(sources.map(::mediaSource))
			exo.prepare()
		}
		update()
	}

	fun add(source: Source, index: Int?) {
		val at = (index ?: exo.mediaItemCount).coerceIn(0, exo.mediaItemCount)
		exo.addMediaSource(at, mediaSource(source))
		if (exo.playbackState == Player.STATE_IDLE) exo.prepare()
		update()
	}

	fun removeAt(index: Int) {
		if (index in 0 until exo.mediaItemCount) exo.removeMediaItem(index)
		update()
	}

	fun skipTo(index: Int) {
		if (index in 0 until exo.mediaItemCount) exo.seekTo(index, 0)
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

	fun play() {
		// At the end, play starts again.
		if (exo.playbackState == Player.STATE_ENDED) exo.seekTo(0, 0)
		exo.play()
	}

	/** Metadata change only what is shown, so the sound plays on. */
	private fun showMetadata() {
		val item = exo.currentMediaItem ?: return
		val index = exo.currentMediaItemIndex
		exo.replaceMediaItem(index, item.buildUpon().setMediaMetadata(metadata ?: MediaMetadata.EMPTY).build())
	}

	fun status(): Map<String, Any?> = mapOf(
		"id" to id,
		"currentTime" to exo.currentPosition.coerceAtLeast(0) / 1000.0,
		"duration" to exo.duration.let { if (it == C.TIME_UNSET) 0.0 else it / 1000.0 },
		"playing" to exo.isPlaying,
		"isLoaded" to (exo.playbackState == Player.STATE_READY || exo.playbackState == Player.STATE_ENDED),
		"isBuffering" to (exo.playbackState == Player.STATE_BUFFERING),
		"didJustFinish" to finished,
		"loop" to when (exo.repeatMode) {
			Player.REPEAT_MODE_ONE -> "single"
			Player.REPEAT_MODE_ALL -> "all"
			else -> "none"
		},
		"muted" to muted,
		"volume" to volume.toDouble(),
		"playbackRate" to exo.playbackParameters.speed.toDouble(),
		"currentIndex" to (if (exo.mediaItemCount == 0) -1 else exo.currentMediaItemIndex),
		"trackCount" to exo.mediaItemCount,
		"error" to error,
	)

	/** Tells JavaScript, if somebody listens. */
	fun update() {
		if (observed) Audio.emit("status:$id", status())
	}

	/** The time moves while it plays, so it is told every [interval]. */
	private fun tick() {
		handler.removeCallbacks(ticker)
		if (!observed || !exo.isPlaying) return
		update()
		handler.postDelayed(ticker, interval)
	}

	override fun onEvents(player: Player, events: Player.Events) {
		if (events.contains(Player.EVENT_PLAYBACK_STATE_CHANGED) && player.playbackState != Player.STATE_BUFFERING) {
			seeking?.complete(Unit)
		}
		if (events.contains(Player.EVENT_IS_PLAYING_CHANGED)) {
			Audio.focus(context).update()
			if (player.isPlaying && Background.player === this) Background.started(context)
		}
		if (events.contains(Player.EVENT_IS_PLAYING_CHANGED) && player.isPlaying) tick() else update()
	}

	override fun onPlaybackStateChanged(state: Int) {
		if (state == Player.STATE_ENDED) ended()
	}

	override fun onMediaItemTransition(item: MediaItem?, reason: Int) {
		// A loop, or the next sound of a list, ends one too.
		if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO || reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT) {
			ended()
		}
		if (item != null && metadata != null && item.mediaMetadata != metadata) showMetadata()
		Audio.emit("track:$id", mapOf("currentIndex" to exo.currentMediaItemIndex))
	}

	private fun ended() {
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
