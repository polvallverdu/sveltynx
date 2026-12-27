package dev.sveltynx.xr

import android.content.ContentResolver
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.view.Surface
import androidx.annotation.RequiresApi
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import dev.sveltynx.ModuleError
import dev.sveltynx.video.VideoPlayer
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlin.math.sqrt

/** What fills the immersive surface: a film or a picture. Everything runs on the main thread. */
internal interface Content {
	/** A whole frame, both eyes. 0 while unknown. */
	val width: Int
	val height: Int
	/** The size became known or changed. */
	var onSize: (() -> Unit)?
	/** It is gone, as its player was released. */
	var onGone: (() -> Unit)?
	fun attach(surface: Surface)
	fun detach(surface: Surface)
	fun release()
}

/** A player of `@sveltynx/video`, whose picture it borrows. It plays on where it was. */
internal class FilmContent(val player: VideoPlayer) : Content, Player.Listener {
	override var onSize: (() -> Unit)? = null
	override var onGone: (() -> Unit)? = null
	private val released = { onGone?.invoke(); Unit }
	override val width get() = player.exo.videoSize.width
	override val height get() = player.exo.videoSize.height

	init {
		player.exo.addListener(this)
		player.onReleased += released
	}

	override fun onVideoSizeChanged(videoSize: VideoSize) {
		onSize?.invoke()
	}

	override fun attach(surface: Surface) = player.lend(surface)

	override fun detach(surface: Surface) = player.takeBack(surface)

	override fun release() {
		player.onReleased -= released
		player.exo.removeListener(this)
	}
}

/** A picture, read once at a size the screen can show. */
internal class PictureContent(private var bitmap: Bitmap?) : Content {
	override var onSize: (() -> Unit)? = null
	override var onGone: (() -> Unit)? = null
	override val width = bitmap?.width ?: 0
	override val height = bitmap?.height ?: 0

	override fun attach(surface: Surface) {
		val picture = bitmap ?: return
		val canvas = try {
			surface.lockHardwareCanvas()
		} catch (_: Exception) {
			surface.lockCanvas(null)
		}
		try {
			canvas.drawColor(Color.BLACK)
			canvas.drawBitmap(picture, null, Rect(0, 0, canvas.width, canvas.height), Paint(Paint.FILTER_BITMAP_FLAG))
		} finally {
			surface.unlockCanvasAndPost(canvas)
		}
	}

	override fun detach(surface: Surface) {}

	override fun release() {
		bitmap?.recycle()
		bitmap = null
	}

	companion object {
		/** Reads [address]: https, `file://`, `content://`, `asset:///` or a path. Away from the main thread. */
		fun load(context: Context, address: String, maxSide: Int): Bitmap {
			val file = when {
				address.startsWith("http://") || address.startsWith("https://") -> download(context, address)
				else -> null
			}
			try {
				if (Build.VERSION.SDK_INT >= 28) return decode(context, file, address, maxSide)
				val open: () -> InputStream = when {
					file != null -> ({ file.inputStream() })
					address.startsWith("asset:///") -> ({ context.assets.open(address.removePrefix("asset:///")) })
					address.startsWith("file://") || address.startsWith(ContentResolver.SCHEME_CONTENT) -> ({
						context.contentResolver.openInputStream(Uri.parse(address)) ?: throw IOException("Cannot open $address")
					})
					else -> ({ File(address).inputStream() })
				}
				val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
				open().use { BitmapFactory.decodeStream(it, null, bounds) }
				if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
					throw ModuleError("ERR_XR_PICTURE", "$address is not a picture Android can read")
				}
				val options = BitmapFactory.Options().apply {
					inSampleSize = PictureSize.sample(bounds.outWidth, bounds.outHeight, maxSide)
					inPreferredConfig = Bitmap.Config.ARGB_8888
				}
				return open().use { BitmapFactory.decodeStream(it, null, options) }
					?: throw ModuleError("ERR_XR_PICTURE", "$address could not be read")
			} finally {
				file?.delete()
			}
		}

		/** At exactly the size to show, where [BitmapFactory] has only a half, a quarter and so on. */
		@RequiresApi(28)
		private fun decode(context: Context, file: File?, address: String, maxSide: Int): Bitmap {
			val source = when {
				file != null -> ImageDecoder.createSource(file)
				address.startsWith("asset:///") -> ImageDecoder.createSource(context.assets, address.removePrefix("asset:///"))
				address.startsWith("file://") || address.startsWith(ContentResolver.SCHEME_CONTENT) ->
					ImageDecoder.createSource(context.contentResolver, Uri.parse(address))
				else -> ImageDecoder.createSource(File(address))
			}
			try {
				return ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
					val (width, height) = PictureSize.fit(info.size.width, info.size.height, maxSide)
					decoder.setTargetSize(width, height)
					decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
				}
			} catch (error: ImageDecoder.DecodeException) {
				throw ModuleError("ERR_XR_PICTURE", "$address is not a picture Android can read", error)
			}
		}

		private fun download(context: Context, address: String): File {
			val file = File.createTempFile("xr", ".picture", context.cacheDir)
			val connection = URL(address).openConnection() as HttpURLConnection
			try {
				connection.connectTimeout = 15_000
				connection.readTimeout = 30_000
				connection.setRequestProperty("accept", "image/*,*/*;q=0.8")
				val status = connection.responseCode
				if (status !in 200..299) throw ModuleError("ERR_XR_PICTURE", "The server answered $status for $address")
				connection.inputStream.use { input -> file.outputStream().use { input.copyTo(it) } }
			} catch (error: Exception) {
				file.delete()
				throw error
			} finally {
				connection.disconnect()
			}
			return file
		}
	}
}

/** How large a picture is read. */
internal object PictureSize {
	/** Android draws no picture of more than 100 MB, which is 26 million pixels. */
	const val MAX_PIXELS = 26_000_000L

	/** The size that brings both sides to at most [maxSide], and all of it to what Android draws. */
	fun fit(width: Int, height: Int, maxSide: Int): Pair<Int, Int> {
		val pixels = width.toDouble() * height
		val scale = minOf(1.0, maxSide.toDouble() / maxOf(width, height), sqrt(MAX_PIXELS / pixels))
		return (width * scale).toInt().coerceAtLeast(1) to (height * scale).toInt().coerceAtLeast(1)
	}

	/** The same as a power of two, for a decoder that takes only those. */
	fun sample(width: Int, height: Int, maxSide: Int): Int {
		val (fitWidth, fitHeight) = fit(width, height, maxSide)
		var size = 1
		while (width / size > fitWidth || height / size > fitHeight) size *= 2
		return size
	}
}
