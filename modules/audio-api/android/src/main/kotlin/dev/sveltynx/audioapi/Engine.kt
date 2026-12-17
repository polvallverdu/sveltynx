package dev.sveltynx.audioapi

import android.content.Context

/**
 * The sound engine of one page, in C++ (cpp/sveltynx/android/Engine.cpp). Made and used on the main
 * thread. [onEvents] gets what settled later: promises, and the engine's events.
 */
internal class Engine(context: Context, private val events: (String, ByteArray) -> Unit) {
	private var handle = create()

	init {
		setDirs(context.filesDir.path, context.cacheDir.path)
		Processors.context = context.applicationContext
	}

	/** Runs the page's operations, and answers with the last one's value and the bytes it points into. */
	fun run(json: String, bytes: ByteArray?): Pair<String, ByteArray> {
		check(handle != 0L) { "The audio engine is closed" }
		val answer = run(handle, json.toByteArray(), bytes)
		return String(answer, Charsets.UTF_8) to lastBytes(handle)
	}

	fun close() {
		if (handle == 0L) return
		destroy(handle)
		handle = 0
	}

	@Suppress("unused") // Called from C++.
	private fun onEvents(json: ByteArray, bytes: ByteArray) = events(String(json, Charsets.UTF_8), bytes)

	private external fun create(): Long
	private external fun run(handle: Long, json: ByteArray, bytes: ByteArray?): ByteArray
	private external fun lastBytes(handle: Long): ByteArray
	private external fun destroy(handle: Long)

	companion object {
		init {
			System.loadLibrary("sveltynx-audio-api")
		}

		@JvmStatic private external fun setDirs(files: String, cache: String)
	}
}
