package dev.sveltynx.camera

import android.content.Context
import android.graphics.Bitmap
import android.graphics.PointF
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageProxy
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.ExecutionException

internal fun createScanner(context: Context, types: Set<String>): Scanner? = GoogleScanner(context, types)

private val FORMATS = mapOf(
	"aztec" to Barcode.FORMAT_AZTEC,
	"codabar" to Barcode.FORMAT_CODABAR,
	"code39" to Barcode.FORMAT_CODE_39,
	"code93" to Barcode.FORMAT_CODE_93,
	"code128" to Barcode.FORMAT_CODE_128,
	"datamatrix" to Barcode.FORMAT_DATA_MATRIX,
	"ean8" to Barcode.FORMAT_EAN_8,
	"ean13" to Barcode.FORMAT_EAN_13,
	"itf14" to Barcode.FORMAT_ITF,
	"pdf417" to Barcode.FORMAT_PDF417,
	"qr" to Barcode.FORMAT_QR_CODE,
	"upc_a" to Barcode.FORMAT_UPC_A,
	"upc_e" to Barcode.FORMAT_UPC_E,
)

/** Google's ML Kit. It is in the app, or Google Play services has it and may still be loading it. */
private class GoogleScanner(private val context: Context, private val types: Set<String>) : Scanner {
	private val client = BarcodeScanning.getClient(
		types.mapNotNull(FORMATS::get).let { formats ->
			val options = BarcodeScannerOptions.Builder()
			if (formats.isNotEmpty()) options.setBarcodeFormats(formats.first(), *formats.drop(1).toIntArray())
			options.build()
		},
	)
	private var isReady = !BuildConfig.SCANNER_IS_LOADED_LATER
	private var isAsked = false
	private var lastLook = 0L

	@OptIn(ExperimentalGetImage::class)
	override fun read(frame: ImageProxy): List<Code> {
		val image = frame.image ?: return emptyList()
		return read(InputImage.fromMediaImage(image, frame.imageInfo.rotationDegrees))
	}

	override fun read(picture: Bitmap) = read(InputImage.fromBitmap(picture, 0))

	private fun read(image: InputImage): List<Code> = try {
		waitForReader()
		Tasks.await(client.process(image)).mapNotNull(::toCode)
	} catch (error: ExecutionException) {
		throw error.cause ?: error
	}

	/** Before it is there, Google's reader would find nothing and not say why. */
	private fun waitForReader() {
		if (isReady) return
		val now = SystemClock.elapsedRealtime()
		if (lastLook == 0L || now - lastLook > 1000) {
			lastLook = now
			val installer = ModuleInstall.getClient(context)
			isReady = Tasks.await(installer.areModulesAvailable(client)).areModulesAvailable()
			if (!isReady && !isAsked) {
				Tasks.await(installer.installModules(ModuleInstallRequest.newBuilder().addApi(client).build()))
				isAsked = true
			}
		}
		if (!isReady) throw NotReady("Google Play services is still loading the scanner")
	}

	private fun toCode(found: Barcode): Code? {
		val text = found.rawValue ?: return null
		val type = FORMATS.entries.firstOrNull { it.value == found.format }?.key ?: return null
		return Code(type, text, found.cornerPoints.orEmpty().map { PointF(it.x.toFloat(), it.y.toFloat()) }).named(types)
	}

	override fun close() = client.close()
}
