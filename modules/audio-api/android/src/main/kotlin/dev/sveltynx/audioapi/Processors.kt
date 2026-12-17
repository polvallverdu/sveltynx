package dev.sveltynx.audioapi

import android.content.Context
import android.content.pm.PackageManager
import android.os.Bundle
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder

private const val PREFIX = "dev.sveltynx.audio.processor."
private const val CHANNELS = 8
private const val FRAMES = 128

/** Finds the app's processors by name, for the engine (cpp/sveltynx/android/Processors.cpp). */
internal object Processors {
	@Volatile var context: Context? = null

	private val names: Bundle by lazy {
		val app = context ?: return@lazy Bundle()
		app.packageManager.getApplicationInfo(app.packageName, PackageManager.GET_META_DATA).metaData ?: Bundle()
	}

	/** A [Host] for a Kotlin class, "library:symbol" for a C function, or null when there is none of [name]. */
	@JvmStatic
	fun find(name: String, options: String, sampleRate: Float): Any? {
		val value = names.getString(PREFIX + name) ?: return null
		if (value.startsWith("native:")) {
			val (library, symbol) = value.removePrefix("native:").split(":", limit = 2)
			System.loadLibrary(library)
			return "$library:$symbol"
		}
		val type = Class.forName(value)
		val given = AudioProcessorOptions(toMap(JSONObject(options)), sampleRate)
		val processor = runCatching { type.getConstructor(AudioProcessorOptions::class.java).newInstance(given) }
			.recoverCatching { if (it is NoSuchMethodException) type.getConstructor().newInstance() else throw it }
			.getOrThrow() as AudioProcessor
		return Host(processor)
	}

	private fun toMap(json: JSONObject): Map<String, Any?> = json.keys().asSequence().associateWith { plain(json.get(it)) }

	private fun plain(value: Any?): Any? = when (value) {
		JSONObject.NULL -> null
		is JSONObject -> toMap(value)
		is JSONArray -> (0 until value.length()).map { plain(value.get(it)) }
		else -> value
	}

	/** One processor, with the memory the engine copies samples into and out of. */
	class Host(private val processor: AudioProcessor) {
		@JvmField val inputs = Array(CHANNELS) { direct() }
		@JvmField val outputs = Array(CHANNELS) { direct() }
		private val inputViews = inputs.map { it.asFloatBuffer() }
		private val outputViews = outputs.map { it.asFloatBuffer() }
		/** Arrays for each number of channels, made before the sound thread needs them. */
		private val ins = Array(CHANNELS + 1) { count -> Array(count) { inputViews[it] } }
		private val outs = Array(CHANNELS + 1) { count -> Array(count) { outputViews[it] } }

		/** On the sound thread, from the engine. */
		@Suppress("unused")
		fun run(channels: Int, frames: Int) {
			for (i in 0 until channels) {
				inputViews[i].clear().limit(frames)
				outputViews[i].clear().limit(frames)
			}
			processor.process(ins[channels], outs[channels], frames)
		}

		private fun direct(): ByteBuffer = ByteBuffer.allocateDirect(FRAMES * 4).order(ByteOrder.nativeOrder())
	}
}
