package dev.sveltynx.sharing

import android.content.ClipData
import android.content.Intent
import android.net.Uri
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.contentUri
import dev.sveltynx.fileOf
import java.net.URLConnection
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class SharingModule : Module() {
	private val isOpen = AtomicBoolean()

	init {
		function("sharedPayloads") { waiting()?.let { payloads(context, it) }.orEmpty() }

		asyncFunction("resolvedSharedPayloads") { waiting()?.let { resolvedPayloads(context, it) }.orEmpty() }

		function("clearSharedPayloads") {
			waiting()
			Incoming.intent = null
			FileStore(context).removeAll()
			Unit
		}

		asyncFunction("share") { args ->
			val options = args.options(0)
			val intent = Intent(Intent.ACTION_SEND).apply { addFile(options) }
			if (!isOpen.compareAndSet(false, true)) {
				throw ModuleError("ERR_SHARING_IN_PROGRESS", "The share sheet is open already")
			}
			try {
				launch(StartActivityForResult(), Intent.createChooser(intent, options.stringOrNull("dialogTitle")))
			} finally {
				isOpen.set(false)
			}
			Unit
		}

		asyncFunction("shareText") { args ->
			val options = args.options(0)
			val message = options.stringOrNull("message")
			val url = options.stringOrNull("url")
			val text = listOfNotNull(message, url?.takeIf { message?.contains(it) != true }).joinToString(" ")
			val title = options.stringOrNull("title")
			val intent = Intent(Intent.ACTION_SEND).apply {
				type = "text/plain"
				if (text.isNotEmpty()) putExtra(Intent.EXTRA_TEXT, text)
				if (title != null) putExtra(Intent.EXTRA_TITLE, title)
				(options.stringOrNull("subject") ?: title)?.let { putExtra(Intent.EXTRA_SUBJECT, it) }
				if (options.stringOrNull("file") != null) addFile(options)
			}
			withContext(Dispatchers.Main) {
				activity.startActivity(Intent.createChooser(intent, options.stringOrNull("dialogTitle") ?: title))
			}
			mapOf("done" to true, "activityType" to null)
		}
	}

	/**
	 * The share that waits. [IncomingShareProvider] sees each one, and this does too, for an app whose
	 * manifest left the provider out. A reload of the page sees the same intent again, and leaves it.
	 */
	private fun waiting(): Intent? {
		Incoming.take(activity.intent)
		return Incoming.intent
	}

	override fun onNewIntent(intent: Intent) {
		if (Incoming.take(intent)) emit("share")
	}

	private fun Intent.addFile(options: Options) {
		val address = options.string("file")
		val known = options.stringOrNull("mimeType")
		val uri: Uri
		if (address.startsWith("content:")) {
			uri = Uri.parse(address)
			type = known ?: context.contentResolver.getType(uri) ?: "*/*"
		} else {
			val file = fileOf(address)
			if (!file.isFile) throw ModuleError("ERR_FILE_NOT_FOUND", "There is no file at $address")
			uri = context.contentUri(file)
			type = known ?: URLConnection.guessContentTypeFromName(file.name) ?: "*/*"
		}
		putExtra(Intent.EXTRA_STREAM, uri)
		// Without it the sheet itself may not read the file, and shows no picture of it.
		clipData = ClipData.newRawUri(null, uri)
		addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
	}
}
