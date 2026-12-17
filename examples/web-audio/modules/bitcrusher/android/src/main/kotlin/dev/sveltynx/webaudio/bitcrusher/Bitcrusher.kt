package dev.sveltynx.webaudio.bitcrusher

import dev.sveltynx.audioapi.AudioProcessor
import dev.sveltynx.audioapi.AudioProcessorOptions
import java.nio.FloatBuffer
import kotlin.math.pow
import kotlin.math.roundToInt

/** Rounds each sample to a few levels: the sound of old game consoles. */
class Bitcrusher(options: AudioProcessorOptions) : AudioProcessor {
	private val steps = 2.0.pow((options.options["bits"] as? Number)?.toInt() ?: 4).toFloat() / 2

	override fun process(input: Array<FloatBuffer>, output: Array<FloatBuffer>, frames: Int) {
		for (channel in input.indices) {
			val from = input[channel]
			val to = output[channel]
			for (i in 0 until frames) to.put(i, (from.get(i) * steps).roundToInt() / steps)
		}
	}
}
