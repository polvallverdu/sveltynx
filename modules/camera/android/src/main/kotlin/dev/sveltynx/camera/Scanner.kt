package dev.sveltynx.camera

import android.graphics.Bitmap
import android.graphics.PointF
import androidx.camera.core.ImageProxy

/**
 * Reads codes. `src/zxing`, `src/google` and `src/none` each have a `createScanner`, and the app's
 * config chooses the folder. It is made, used and closed away from the main thread, by one at a time.
 */
internal interface Scanner : AutoCloseable {
	/** The corners are in the picture as it stands upright. */
	fun read(frame: ImageProxy): List<Code>

	/** Both throw [NotReady] for one that is still being loaded. */
	fun read(picture: Bitmap): List<Code>
}

/** It cannot read now, and may be able to soon. */
internal class NotReady(message: String) : Exception(message)

/** [type] is one of the names that JavaScript uses. The [corners] go around the code. */
internal data class Code(val type: String, val data: String, val corners: List<PointF>) {
	fun toMap(): Map<String, Any?> {
		val left = corners.minOfOrNull { it.x } ?: 0f
		val top = corners.minOfOrNull { it.y } ?: 0f
		return mapOf(
			"type" to type,
			"data" to data,
			"cornerPoints" to corners.map { point(it.x, it.y) },
			"bounds" to mapOf(
				"origin" to point(left, top),
				"size" to mapOf(
					"width" to ((corners.maxOfOrNull { it.x } ?: 0f) - left).toDouble(),
					"height" to ((corners.maxOfOrNull { it.y } ?: 0f) - top).toDouble(),
				),
			),
		)
	}

	private fun point(x: Float, y: Float) = mapOf("x" to x.toDouble(), "y" to y.toDouble())
}

/** A UPC-A code is an EAN-13 one that starts with a zero, and readers differ in what they call it. */
internal fun Code.named(wanted: Set<String>): Code? = when {
	type == "ean13" && data.length == 13 && data.startsWith("0") && "upc_a" in wanted ->
		copy(type = "upc_a", data = data.drop(1))
	type == "upc_a" && "upc_a" !in wanted && "ean13" in wanted ->
		copy(type = "ean13", data = data.padStart(13, '0'))
	// Readers know codes of this kind with any even number of digits.
	type == "itf14" && data.length != 14 -> null
	else -> takeIf { type in wanted }
}

/** Tells whether a code just came into sight, or came back after a second. */
internal class Sightings {
	private val seen = mutableMapOf<String, Long>()

	fun isNew(code: Code, now: Long): Boolean {
		seen.values.removeAll { now - it > 1000 }
		return seen.put("${code.type} ${code.data}", now) == null
	}
}
