package dev.sveltynx

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import com.facebook.imagepipeline.animated.base.AnimatedDrawableFrameInfo
import com.facebook.imagepipeline.animated.base.AnimatedDrawableFrameInfo.BlendOperation
import com.facebook.imagepipeline.animated.base.AnimatedDrawableFrameInfo.DisposalMethod
import com.facebook.imagepipeline.animated.base.AnimatedImage
import com.facebook.imagepipeline.animated.base.AnimatedImageFrame
import com.facebook.imagepipeline.animated.base.AnimatedImageResult
import com.facebook.imagepipeline.common.ImageDecodeOptions
import com.facebook.imagepipeline.decoder.DecodeException
import com.facebook.imagepipeline.decoder.ImageDecoder
import com.facebook.imagepipeline.image.CloseableAnimatedImage
import com.facebook.imagepipeline.image.CloseableImage
import com.facebook.imagepipeline.image.EncodedImage
import com.facebook.imagepipeline.image.QualityInfo
import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Plays WebP pictures that move. Fresco's own reader of them comes with a native library of 1 MB
 * that is not made for 16 KB memory pages, so this one reads the frames out of the file, and
 * Android's own WebP reader draws each one. Fresco puts the frames together.
 */
internal class AnimatedWebpDecoder : ImageDecoder {
	override fun decode(
		encodedImage: EncodedImage,
		length: Int,
		qualityInfo: QualityInfo,
		options: ImageDecodeOptions,
	): CloseableImage {
		val bytes = encodedImage.inputStream?.use { input ->
			ByteArrayOutputStream(maxOf(length, 0)).also { input.copyTo(it) }.toByteArray()
		}
		val image = bytes?.let { AnimatedWebp.read(it) } ?: throw DecodeException("Not a moving WebP picture", encodedImage)
		return CloseableAnimatedImage(AnimatedImageResult.forAnimatedImage(image), false)
	}
}

internal class AnimatedWebp private constructor(
	private val size: Int,
	private val width: Int,
	private val height: Int,
	private val loops: Int,
	private val frames: List<Frame>,
) : AnimatedImage {
	internal class Frame(
		val x: Int,
		val y: Int,
		val w: Int,
		val h: Int,
		private val ms: Int,
		val dispose: Boolean,
		val blend: Boolean,
		/** The frame alone, as a still WebP picture. */
		private val still: ByteArray,
	) : AnimatedImageFrame {
		override fun dispose() {}

		override fun renderFrame(width: Int, height: Int, bitmap: Bitmap) {
			val picture = BitmapFactory.decodeByteArray(still, 0, still.size) ?: return
			// SRC writes over what the bitmap had, transparent parts too.
			val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply { xfermode = PorterDuffXfermode(PorterDuff.Mode.SRC) }
			Canvas(bitmap).drawBitmap(picture, null, Rect(0, 0, width, height), paint)
			picture.recycle()
		}

		override fun getDurationMs() = ms

		override fun getWidth() = w

		override fun getHeight() = h

		override fun getXOffset() = x

		override fun getYOffset() = y
	}

	override fun dispose() {}

	override fun getWidth() = width

	override fun getHeight() = height

	override fun getFrameCount() = frames.size

	override fun getDuration() = frames.sumOf { it.durationMs }

	override fun getFrameDurations() = IntArray(frames.size) { frames[it].durationMs }

	override fun getLoopCount() = loops

	override fun getFrame(index: Int): AnimatedImageFrame = frames[index]

	override fun doesRenderSupportScaling() = false

	override fun getSizeInBytes() = size

	override fun getFrameInfo(index: Int): AnimatedDrawableFrameInfo {
		val frame = frames[index]
		return AnimatedDrawableFrameInfo(
			index,
			frame.x,
			frame.y,
			frame.w,
			frame.h,
			if (frame.blend) BlendOperation.BLEND_WITH_PREVIOUS else BlendOperation.NO_BLEND,
			if (frame.dispose) DisposalMethod.DISPOSE_TO_BACKGROUND else DisposalMethod.DISPOSE_DO_NOT,
		)
	}

	override fun getAnimatedBitmapConfig(): Bitmap.Config = Bitmap.Config.ARGB_8888

	companion object {
		/** The frames of a WebP file that moves, or null if it is not one. */
		fun read(bytes: ByteArray): AnimatedWebp? {
			val data = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
			if (bytes.size < 12 || tag(bytes, 0) != "RIFF" || tag(bytes, 8) != "WEBP") return null
			var width = 0
			var height = 0
			var loops = 0
			val frames = mutableListOf<Frame>()
			for ((name, start, size) in chunks(bytes, 12, bytes.size)) {
				when (name) {
					"VP8X" -> if (size >= 10) {
						width = int24(data, start + 4) + 1
						height = int24(data, start + 7) + 1
					}
					"ANIM" -> if (size >= 6) loops = data.getShort(start + 4).toInt() and 0xffff
					"ANMF" -> if (size >= 16) {
						val flags = bytes[start + 15].toInt()
						frames += Frame(
							x = int24(data, start) * 2,
							y = int24(data, start + 3) * 2,
							w = int24(data, start + 6) + 1,
							h = int24(data, start + 9) + 1,
							ms = int24(data, start + 12),
							dispose = flags and 1 != 0,
							blend = flags and 2 == 0,
							still = still(bytes, start + 16, start + size, int24(data, start + 6), int24(data, start + 9)),
						)
					}
				}
			}
			if (frames.isEmpty() || width == 0) return null
			return AnimatedWebp(bytes.size, width, height, loops, frames)
		}

		private data class Chunk(val name: String, val start: Int, val size: Int)

		private fun chunks(bytes: ByteArray, from: Int, to: Int) = sequence {
			var at = from
			while (at + 8 <= to) {
				val size = ByteBuffer.wrap(bytes, at + 4, 4).order(ByteOrder.LITTLE_ENDIAN).int
				if (size < 0 || at + 8 + size > to) break
				yield(Chunk(tag(bytes, at), at + 8, size))
				at += 8 + size + (size and 1)
			}
		}

		/**
		 * A still WebP file of one frame's ALPH and VP8 or VP8L chunks. With ALPH it needs a VP8X
		 * chunk that says the picture has transparency.
		 */
		private fun still(bytes: ByteArray, from: Int, to: Int, widthLess1: Int, heightLess1: Int): ByteArray {
			val parts = chunks(bytes, from, to).filter { it.name in setOf("ALPH", "VP8 ", "VP8L") }.toList()
			val body = ByteArrayOutputStream()
			if (parts.any { it.name == "ALPH" }) {
				val header = ByteBuffer.allocate(18).order(ByteOrder.LITTLE_ENDIAN)
				header.put("VP8X".toByteArray()).putInt(10).put(0x10).put(ByteArray(3))
				putInt24(header, widthLess1)
				putInt24(header, heightLess1)
				body.write(header.array())
			}
			for (part in parts) {
				val padded = part.size + (part.size and 1)
				body.write(bytes, part.start - 8, 8 + minOf(padded, bytes.size - part.start))
			}
			val riff = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN)
			riff.put("RIFF".toByteArray()).putInt(4 + body.size()).put("WEBP".toByteArray())
			return riff.array() + body.toByteArray()
		}

		private fun tag(bytes: ByteArray, at: Int) = String(bytes, at, 4, Charsets.US_ASCII)

		private fun int24(data: ByteBuffer, at: Int) =
			(data.get(at).toInt() and 0xff) or
				((data.get(at + 1).toInt() and 0xff) shl 8) or
				((data.get(at + 2).toInt() and 0xff) shl 16)

		private fun putInt24(buffer: ByteBuffer, value: Int) {
			buffer.put(value.toByte()).put((value shr 8).toByte()).put((value shr 16).toByte())
		}
	}
}
