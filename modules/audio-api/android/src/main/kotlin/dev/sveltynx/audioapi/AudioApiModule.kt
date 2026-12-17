package dev.sveltynx.audioapi

import android.media.AudioManager
import dev.sveltynx.Module

/**
 * The Web Audio API. The page's AudioContext and its nodes live in the engine, and the page sends it
 * operations in batches (see src/bridge.ts). Each page has its own engine, which stops with it.
 */
class AudioApiModule : Module() {
	private var started = false
	private val engine by lazy {
		started = true
		Engine(context) { json, bytes -> emit("events", answer(json, bytes)) }
	}

	init {
		function("run") { args ->
			val (json, bytes) = engine.run(args.string(0), args.bytesOrNull(1))
			answer(json, bytes)
		}
		function("sampleRate") {
			val manager = context.getSystemService(AudioManager::class.java)
			manager?.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE)?.toIntOrNull() ?: 48000
		}
	}

	// Bytes go to the page as text, so none are sent when there are none.
	private fun answer(json: String, bytes: ByteArray) =
		if (bytes.isEmpty()) mapOf("json" to json) else mapOf("json" to json, "bytes" to bytes)

	override fun onDestroy() {
		if (started) engine.close()
	}
}
