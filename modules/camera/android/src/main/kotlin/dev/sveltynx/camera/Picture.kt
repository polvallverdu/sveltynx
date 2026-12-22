package dev.sveltynx.camera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.PointF
import dev.sveltynx.bytesOf
import java.io.IOException

/** A picture as the scanner gets it, which is smaller than the file's if that one is very large. */
internal class Picture(val bitmap: Bitmap, private val shrunk: Int) {
	fun original(point: PointF) = PointF(point.x * shrunk, point.y * shrunk)
}

private const val LARGEST = 4096

internal fun Context.readPicture(uri: String): Picture {
	val bytes = bytesOf(uri)
	val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
	BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
	var shrunk = 1
	while (maxOf(size.outWidth, size.outHeight) / shrunk > LARGEST) shrunk *= 2
	val options = BitmapFactory.Options().apply { inSampleSize = shrunk }
	val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw IOException("It is not a picture")
	return Picture(bitmap, shrunk)
}
