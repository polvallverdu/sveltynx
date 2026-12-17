package dev.sveltynx.audio

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import java.io.File
import java.util.UUID
import kotlin.math.log10

/** Records the microphone into a file in the cache, with Android's MediaRecorder. Used on the main thread. */
internal class AudioRecorder(
	val id: String,
	private val context: Context,
	private var options: Options,
	private val emit: (String, Any?) -> Unit,
) {
	private var recorder: MediaRecorder? = null
	private var file: File? = null
	private var prepared = false
	private var recording = false
	/** Milliseconds recorded before the last start, and when it started. */
	private var before = 0L
	private var since = 0L
	private var url: String? = null

	/** The page reads the status, so it gets it at each interval while recording. */
	var observed = false
		set(value) {
			field = value
			tick()
		}
	private val handler = Handler(Looper.getMainLooper())
	private val ticker = Runnable { tick() }
	private val stopper = Runnable { stop() }

	fun prepare(newOptions: Options?) {
		if (recording) throw ModuleError("ERR_RECORDER_BUSY", "The recorder is recording")
		newOptions?.let { options = it }
		discard()
		val extension = options.stringOrNull("extension") ?: ".m4a"
		val folder = File(context.cacheDir, "Audio").apply { mkdirs() }
		val output = File(folder, "recording-${UUID.randomUUID()}$extension")
		val made = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
		try {
			made.setAudioSource(MediaRecorder.AudioSource.MIC)
			made.setOutputFormat(format(options.stringOrNull("outputFormat") ?: "default"))
			made.setAudioEncoder(encoder(options.stringOrNull("audioEncoder") ?: "default"))
			options.intOrNull("sampleRate")?.let(made::setAudioSamplingRate)
			options.intOrNull("numberOfChannels")?.let(made::setAudioChannels)
			options.intOrNull("bitRate")?.let(made::setAudioEncodingBitRate)
			options.longOrNull("maxFileSize")?.let(made::setMaxFileSize)
			made.setOutputFile(output.path)
			made.setOnErrorListener { _, what, _ -> fail("The recorder stopped with error $what") }
			made.setOnInfoListener { _, what, _ ->
				if (what == MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED) stop()
			}
			made.prepare()
		} catch (error: Exception) {
			made.release()
			output.delete()
			throw ModuleError("ERR_RECORDER_PREPARE", "The recorder could not start: ${error.message}", error)
		}
		recorder = made
		file = output
		prepared = true
		before = 0
		url = null
		update()
	}

	/** Starts, or goes on after a pause. Stops by itself after [seconds] when given. */
	fun record(seconds: Double?) {
		if (!prepared) prepare(null)
		val made = recorder ?: return
		if (!recording) {
			if (before == 0L && since == 0L) made.start() else made.resume()
			recording = true
			since = SystemClock.elapsedRealtime()
		}
		handler.removeCallbacks(stopper)
		if (seconds != null) handler.postDelayed(stopper, (seconds * 1000).toLong().coerceAtLeast(0))
		tick()
	}

	fun pause() {
		val made = recorder ?: return
		if (!recording) return
		handler.removeCallbacks(stopper)
		made.pause()
		before = elapsed()
		recording = false
		update()
	}

	/** Ends the file, and tells its address. */
	fun stop(): Map<String, Any?> {
		handler.removeCallbacks(stopper)
		handler.removeCallbacks(ticker)
		val made = recorder ?: return status()
		val started = recording || before > 0
		before = elapsed()
		recording = false
		recorder = null
		prepared = false
		since = 0
		try {
			if (started) made.stop()
			url = file?.takeIf { started }?.let { "file://${it.path}" }
		} catch (error: RuntimeException) {
			// Stopped too soon after starting: the file has no sound in it.
			file?.delete()
			url = null
			made.release()
			fail("The recording is empty, as it stopped right after it started")
			return status()
		}
		made.release()
		if (!started) file?.delete()
		file = null
		emit("recording:$id", mapOf("id" to id, "isFinished" to true, "hasError" to false, "error" to null, "url" to url))
		update()
		return status()
	}

	fun status(): Map<String, Any?> = buildMap {
		put("id", id)
		put("canRecord", prepared)
		put("isRecording", recording)
		put("durationMillis", elapsed())
		put("url", url)
		if (options.booleanOrNull("isMeteringEnabled") == true) put("metering", metering())
	}

	fun release() {
		handler.removeCallbacks(stopper)
		handler.removeCallbacks(ticker)
		discard()
	}

	private fun discard() {
		val made = recorder ?: return
		if (recording || before > 0) runCatching { made.stop() }
		made.release()
		file?.delete()
		recorder = null
		file = null
		prepared = false
		recording = false
		before = 0
		since = 0
	}

	private fun elapsed() = before + if (recording) SystemClock.elapsedRealtime() - since else 0

	/** Decibels below the loudest sound, from -160 to 0. */
	private fun metering(): Double {
		val amplitude = if (recording) recorder?.maxAmplitude ?: 0 else 0
		return if (amplitude <= 0) -160.0 else (20 * log10(amplitude / 32767.0)).coerceIn(-160.0, 0.0)
	}

	private fun fail(message: String) {
		handler.removeCallbacks(stopper)
		handler.removeCallbacks(ticker)
		recorder?.release()
		recorder = null
		file?.delete()
		file = null
		prepared = false
		recording = false
		emit("recording:$id", mapOf("id" to id, "isFinished" to true, "hasError" to true, "error" to message, "url" to null))
		update()
	}

	private fun update() {
		if (observed) emit("recorder:$id", status())
	}

	private fun tick() {
		handler.removeCallbacks(ticker)
		update()
		if (observed && recording) handler.postDelayed(ticker, INTERVAL)
	}

	private fun format(name: String) = when (name) {
		"default" -> MediaRecorder.OutputFormat.DEFAULT
		"3gp" -> MediaRecorder.OutputFormat.THREE_GPP
		"mpeg4" -> MediaRecorder.OutputFormat.MPEG_4
		"amrnb" -> MediaRecorder.OutputFormat.AMR_NB
		"amrwb" -> MediaRecorder.OutputFormat.AMR_WB
		"aac_adts" -> MediaRecorder.OutputFormat.AAC_ADTS
		"webm" -> MediaRecorder.OutputFormat.WEBM
		else -> throw ModuleError("ERR_INVALID_ARGUMENT", "There is no output format \"$name\"")
	}

	private fun encoder(name: String) = when (name) {
		"default" -> MediaRecorder.AudioEncoder.DEFAULT
		"amr_nb" -> MediaRecorder.AudioEncoder.AMR_NB
		"amr_wb" -> MediaRecorder.AudioEncoder.AMR_WB
		"aac" -> MediaRecorder.AudioEncoder.AAC
		"he_aac" -> MediaRecorder.AudioEncoder.HE_AAC
		"aac_eld" -> MediaRecorder.AudioEncoder.AAC_ELD
		else -> throw ModuleError("ERR_INVALID_ARGUMENT", "There is no audio encoder \"$name\"")
	}

	companion object {
		/** The levels come 10 times a second, below the 20 a second the bridge can take. */
		const val INTERVAL = 100L
	}
}
