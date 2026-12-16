package dev.sveltynx.clipboard

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.os.PersistableBundle
import android.text.Html
import android.util.Base64
import android.webkit.MimeTypeMap
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.contentUri
import dev.sveltynx.openFile
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.util.UUID

private const val TEXT = ClipDescription.MIMETYPE_TEXT_PLAIN
private const val HTML = ClipDescription.MIMETYPE_TEXT_HTML
private const val IMAGE = "image/*"

class ClipboardModule : Module() {
	private val clipboard by lazy {
		context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
			?: throw ModuleError("ERR_CLIPBOARD_UNAVAILABLE", "The phone has no clipboard")
	}
	private val first get() = clipboard.primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)
	private var lastChange = -1L

	// Android tells twice about some copies.
	private val listener = ClipboardManager.OnPrimaryClipChangedListener {
		val description = clipboard.primaryClipDescription ?: return@OnPrimaryClipChangedListener
		if (Build.VERSION.SDK_INT >= 26) {
			if (description.timestamp == lastChange) return@OnPrimaryClipChangedListener
			lastChange = description.timestamp
		}
		emit("change", mapOf("contentTypes" to buildList {
			if (description.hasText) add("plain-text")
			if (description.hasMimeType(HTML)) add("html")
			if (description.hasMimeType(IMAGE)) add("image")
		}))
	}

	init {
		asyncFunction("getString") { args ->
			val item = first
			when {
				item == null -> ""
				args.string(0) == "html" -> item.coerceToHtmlText(context)
				item.text == null && item.htmlText != null -> plain(item.htmlText)
				else -> item.coerceToText(context).toString()
			}
		}
		asyncFunction("setString") { args ->
			val text = args.string(0)
			val clip = if (args.string(1) == "html") ClipData.newHtmlText(null, plain(text), text)
				else ClipData.newPlainText(null, text)
			copy(clip, args.options(2))
		}
		asyncFunction("hasString") { clipboard.primaryClipDescription?.hasText == true }

		for (name in listOf("getUrl", "setUrl", "hasUrl")) asyncFunction(name) {
			throw ModuleError("ERR_UNAVAILABLE", "Android keeps links as text. Use getStringAsync and setStringAsync")
		}

		asyncFunction("getImage") { args ->
			val uri = first?.takeIf { clipboard.primaryClipDescription?.hasMimeType(IMAGE) == true }?.uri
				?: return@asyncFunction null
			val type = args.string(0)
			val picture = decode(uri)
			val bytes = ByteArrayOutputStream()
			picture.compress(
				if (type == "png") Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG,
				(args.double(1) * 100).toInt().coerceIn(0, 100),
				bytes,
			)
			mapOf(
				"data" to "data:image/$type;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP),
				"size" to mapOf("width" to picture.width, "height" to picture.height),
			)
		}
		asyncFunction("setImage") { args ->
			val bytes = try {
				Base64.decode(args.string(0), Base64.DEFAULT)
			} catch (error: IllegalArgumentException) {
				throw ModuleError("ERR_INVALID_IMAGE", "The picture is not in Base64", error)
			}
			val found = BitmapFactory.Options().apply { inJustDecodeBounds = true }
			BitmapFactory.decodeByteArray(bytes, 0, bytes.size, found)
			val ending = found.outMimeType?.let(MimeTypeMap.getSingleton()::getExtensionFromMimeType)
				?: throw ModuleError("ERR_INVALID_IMAGE", "Android does not know this kind of picture")
			val folder = File(context.cacheDir, "sveltynx-clipboard").apply { mkdirs() }
			val file = File(folder, "${UUID.randomUUID()}.$ending").apply { writeBytes(bytes) }
			copy(ClipData.newUri(context.contentResolver, null, context.contentUri(file)), args.options(1))
			// The clipboard holds one picture, and reads it from here.
			folder.listFiles()?.forEach { if (it != file) it.delete() }
		}
		asyncFunction("hasImage") { clipboard.primaryClipDescription?.hasMimeType(IMAGE) == true }
	}

	override fun onObserve(event: String, observed: Boolean) {
		if (observed) clipboard.addPrimaryClipChangedListener(listener)
		else clipboard.removePrimaryClipChangedListener(listener)
	}

	override fun onDestroy() = clipboard.removePrimaryClipChangedListener(listener)

	private fun copy(clip: ClipData, options: Options) {
		if (options.booleanOrNull("isSensitive") == true) {
			// It has this name on every version. Those before 13 do not look at it, but keyboards may.
			clip.description.extras = PersistableBundle().apply {
				putBoolean("android.content.extra.IS_SENSITIVE", true)
			}
		}
		clipboard.setPrimaryClip(clip)
	}

	private val ClipDescription.hasText get() = hasMimeType(TEXT) || hasMimeType(HTML)

	private fun plain(html: String) = Html.fromHtml(html, Html.FROM_HTML_MODE_LEGACY).toString()

	private fun decode(uri: Uri): Bitmap = try {
		if (Build.VERSION.SDK_INT >= 28) {
			ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, _, _ ->
				decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
			}
		} else {
			context.openFile(uri.toString()).use(BitmapFactory::decodeStream)
				?: throw IOException("Android does not know this kind of picture")
		}
	} catch (error: SecurityException) {
		throw ModuleError("ERR_NO_PERMISSION", "The app that copied the picture does not share it", error)
	} catch (error: IOException) {
		throw ModuleError("ERR_PASTE_FAILURE", "The picture could not be read: ${error.message}", error)
	}
}
