package dev.sveltynx.brightness

import android.os.SystemClock
import androidx.camera.core.ImageProxy
import dev.sveltynx.camera.FrameProcessor

/** How bright the camera's picture is, from 0 to 255, twice a second: the example of a frame processor. */
class Brightness : FrameProcessor {
	private var told = 0L

	override fun process(frame: ImageProxy): Map<String, Any?>? {
		val now = SystemClock.elapsedRealtime()
		if (now - told < 500) return null
		told = now
		// The first plane is the light of each pixel. Every 16th pixel is enough.
		val plane = frame.planes[0]
		val buffer = plane.buffer
		var sum = 0L
		var count = 0
		for (y in 0 until frame.height step 16) {
			for (x in 0 until frame.width step 16) {
				sum += buffer.get(y * plane.rowStride + x * plane.pixelStride).toInt() and 0xFF
				count++
			}
		}
		return mapOf("brightness" to sum.toDouble() / count, "width" to frame.width, "height" to frame.height)
	}
}
