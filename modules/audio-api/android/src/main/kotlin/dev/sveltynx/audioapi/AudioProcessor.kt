package dev.sveltynx.audioapi

import java.nio.FloatBuffer

/**
 * Your own sound processing: the page makes it with `new AudioWorkletNode(context, "name")`, as with
 * an AudioWorklet in a browser. Name the class in your module's AndroidManifest.xml:
 *
 * ```xml
 * <meta-data android:name="dev.sveltynx.audio.processor.bitcrusher" android:value="com.example.Bitcrusher" />
 * ```
 *
 * The class has a constructor that takes [AudioProcessorOptions], or one that takes nothing.
 * The garbage collector can pause Kotlin, and a pause is a click, so for instruments prefer C
 * (sveltynx_audio_processor.h).
 */
interface AudioProcessor {
	/**
	 * On the sound thread, for each 128 frames: about every 3 ms. Do not allocate, lock or wait.
	 * [input] and [output] have one buffer for each channel, each of [frames] samples from position 0.
	 */
	fun process(input: Array<FloatBuffer>, output: Array<FloatBuffer>, frames: Int)
}

/** What the page gave as `processorOptions`, and the context's sample rate. */
class AudioProcessorOptions(val options: Map<String, Any?>, val sampleRate: Float)
