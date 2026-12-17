package dev.sveltynx.camera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.PointF
import android.util.Base64
import dev.sveltynx.currentAddress
import dev.sveltynx.openFile
import dev.sveltynx.request
import java.io.IOException
import java.io.InputStream

/** A picture as the scanner gets it, which is smaller than the file's if that one is very large. */
internal class Picture(val bitmap: Bitmap, private val shrunk: Int) {
	fun original(point: PointF) = PointF(point.x * shrunk, point.y * shrunk)
}

private const val LARGEST = 4096

internal fun Context.readPicture(uri: String): Picture {
	val bytes = read(currentAddress(uri))
	val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
	BitmapFactory.decodeByteArray(bytes, 0, bytes.size, size)
	var shrunk = 1
	while (maxOf(size.outWidth, size.outHeight) / shrunk > LARGEST) shrunk *= 2
	val options = BitmapFactory.Options().apply { inSampleSize = shrunk }
	val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options) ?: throw IOException("It is not a picture")
	return Picture(bitmap, shrunk)
}

private fun Context.read(uri: String): ByteArray = when {
	uri.startsWith("http") -> request(uri) { answer ->
		if (answer.responseCode != 200) throw IOException("The server answered ${answer.responseCode}")
		answer.inputStream.use(InputStream::readBytes)
	}
	// A small imported picture, while developing.
	uri.startsWith("data:") -> {
		val comma = uri.indexOf(',')
		if (!uri.substring(0, comma.coerceAtLeast(0)).endsWith(";base64")) throw IOException("It is not in base64")
		Base64.decode(uri.substring(comma + 1), Base64.DEFAULT)
	}
	// What came with the app.
	uri.startsWith("asset:///") -> assets.open(uri.removePrefix("asset:///")).use(InputStream::readBytes)
	else -> openFile(uri).use(InputStream::readBytes)
}
