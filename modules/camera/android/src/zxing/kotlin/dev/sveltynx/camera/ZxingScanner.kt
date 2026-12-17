package dev.sveltynx.camera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.PointF
import androidx.camera.core.ImageProxy
import zxingcpp.BarcodeReader
import zxingcpp.BarcodeReader.Format

@Suppress("UNUSED_PARAMETER")
internal fun createScanner(context: Context, types: Set<String>): Scanner? = ZxingScanner(types)

private val FORMATS = mapOf(
	"aztec" to Format.AZTEC,
	"codabar" to Format.CODABAR,
	"code39" to Format.CODE_39,
	"code93" to Format.CODE_93,
	"code128" to Format.CODE_128,
	"datamatrix" to Format.DATA_MATRIX,
	"ean8" to Format.EAN_8,
	"ean13" to Format.EAN_13,
	"itf14" to Format.ITF,
	"pdf417" to Format.PDF_417,
	"qr" to Format.QR_CODE,
	"upc_a" to Format.UPC_A,
	"upc_e" to Format.UPC_E,
)

private class ZxingScanner(private val types: Set<String>) : Scanner {
	private val reader = BarcodeReader(
		BarcodeReader.Options(
			formats = types.mapNotNull(FORMATS::get).toSet(),
			tryHarder = true,
			tryRotate = true,
			tryInvert = true,
			tryDownscale = true,
			textMode = BarcodeReader.TextMode.PLAIN,
		),
	)

	override fun read(frame: ImageProxy) = reader.read(frame).mapNotNull(::toCode)

	override fun read(picture: Bitmap) = reader.read(picture).mapNotNull(::toCode)

	private fun toCode(found: BarcodeReader.Result): Code? {
		val text = found.text ?: return null
		val corners = found.position.run { listOf(topLeft, topRight, bottomRight, bottomLeft) }
		return Code(typeOf(found.format), text, corners.map { PointF(it.x.toFloat(), it.y.toFloat()) }).named(types)
	}

	/** It tells some kinds of a format apart, such as `QR_CODE_MODEL_2`. */
	private fun typeOf(format: Format): String =
		FORMATS.entries.firstOrNull { it.value == format }?.key
			?: FORMATS.entries.sortedByDescending { it.value.name.length }
				.firstOrNull { format.name.startsWith(it.value.name) }?.key
			?: format.name.lowercase()

	override fun close() {}
}
