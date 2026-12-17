package dev.sveltynx.mailcomposer

import android.content.ClipData
import android.content.Intent
import android.content.pm.ResolveInfo
import android.net.Uri
import android.text.Html
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import dev.sveltynx.Module
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.contentUri
import dev.sveltynx.fileOf

private const val MAILTO = "mailto:"

class MailComposerModule : Module() {
	init {
		asyncFunction("isAvailable") { clients().isNotEmpty() }

		// Sync, as in Expo.
		function("getClients") {
			val packages = context.packageManager
			clients().map { info ->
				val name = info.activityInfo.packageName
				mapOf(
					"label" to packages.getApplicationLabel(packages.getApplicationInfo(name, 0)).toString(),
					"packageName" to name,
				)
			}
		}

		asyncFunction("composeAsync") { args ->
			val options = args.options(0)
			val intents = clients().map { mailIntent(options, it) }.toMutableList()
			if (intents.isEmpty()) throw ModuleError("ERR_MAIL_UNAVAILABLE", "There is no app to write an email")
			val chooser = Intent.createChooser(intents.removeAt(intents.lastIndex), null).apply {
				putExtra(Intent.EXTRA_INITIAL_INTENTS, intents.toTypedArray())
				addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
			}
			launch(StartActivityForResult(), chooser)
			// Android does not say whether it was sent.
			mapOf("status" to "sent")
		}
	}

	private fun clients(): List<ResolveInfo> =
		context.packageManager.queryIntentActivities(Intent(Intent.ACTION_SENDTO, Uri.parse(MAILTO)), 0)

	private fun Options.strings(key: String): Array<String>? =
		listOrNull(key)?.let { list -> Array(list.size) { list.string(it) } }

	private fun mailIntent(options: Options, client: ResolveInfo): Intent {
		val attachments = options.strings("attachments").orEmpty()
		val intent = Intent(if (attachments.isEmpty()) Intent.ACTION_SENDTO else Intent.ACTION_SEND_MULTIPLE)
		intent.setClassName(client.activityInfo.packageName, client.activityInfo.name)
		options.strings("recipients")?.let { intent.putExtra(Intent.EXTRA_EMAIL, it) }
		options.strings("ccRecipients")?.let { intent.putExtra(Intent.EXTRA_CC, it) }
		options.strings("bccRecipients")?.let { intent.putExtra(Intent.EXTRA_BCC, it) }
		options.stringOrNull("subject")?.let { intent.putExtra(Intent.EXTRA_SUBJECT, it) }
		options.stringOrNull("body")?.let { body ->
			val text: CharSequence =
				if (options.booleanOrNull("isHtml") == true) Html.fromHtml(body, Html.FROM_HTML_MODE_COMPACT) else body
			intent.putExtra(Intent.EXTRA_TEXT, text)
		}
		if (attachments.isNotEmpty()) {
			val uris = ArrayList(attachments.map { address ->
				if (address.startsWith("content:")) Uri.parse(address) else {
					val file = fileOf(address)
					if (!file.isFile) throw ModuleError("ERR_FILE_NOT_FOUND", "There is no file at $address")
					context.contentUri(file)
				}
			})
			intent.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris)
			intent.type = "*/*"
			intent.clipData = ClipData.newRawUri(null, uris[0]).also { for (uri in uris.drop(1)) it.addItem(ClipData.Item(uri)) }
			intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
		}
		return intent
	}
}
