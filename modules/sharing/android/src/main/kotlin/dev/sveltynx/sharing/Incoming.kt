package dev.sveltynx.sharing

import android.app.Activity
import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.os.Bundle
import android.os.Build
import android.os.Parcelable
import android.provider.OpenableColumns
import android.util.Patterns
import dev.sveltynx.ModuleError
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID

/**
 * What another app shared with this one, as in expo-sharing. It outlives the page, which a reload
 * makes anew, and the module with it.
 */
internal object Incoming {
	/** The share that is waiting, until JavaScript clears it. */
	var intent: Intent? = null

	/** The intent that started the activity, so that a reload of the page does not take it again. */
	var seen: Intent? = null

	fun isShare(intent: Intent?) =
		intent?.type != null && (intent.action == Intent.ACTION_SEND || intent.action == Intent.ACTION_SEND_MULTIPLE)

	/** Keeps a share it has not seen yet. Whether it was one. */
	fun take(intent: Intent?): Boolean {
		if (!isShare(intent) || intent === seen) return false
		seen = intent
		this.intent = Intent(intent)
		return true
	}
}

/**
 * Sees each share as the activity gets it, before any page asks: the module is made only when
 * JavaScript first calls it, and a later link takes the share's place as the activity's intent.
 * The manifest has it only when sveltynx.config.js lets other apps share with this one.
 */
class IncomingShareProvider : ContentProvider() {
	override fun onCreate(): Boolean {
		(context?.applicationContext as? Application)?.registerActivityLifecycleCallbacks(
			object : Application.ActivityLifecycleCallbacks {
				override fun onActivityCreated(activity: Activity, state: Bundle?) {
					// Not again when Android makes the activity anew with the same intent.
					if (state == null) Incoming.take(activity.intent)
				}

				// After `onNewIntent`, whose intent the activity keeps.
				override fun onActivityResumed(activity: Activity) {
					Incoming.take(activity.intent)
				}

				override fun onActivityStarted(activity: Activity) {}
				override fun onActivityPaused(activity: Activity) {}
				override fun onActivityStopped(activity: Activity) {}
				override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) {}
				override fun onActivityDestroyed(activity: Activity) {}
			},
		)
		return true
	}

	override fun query(uri: Uri, projection: Array<String>?, selection: String?, args: Array<String>?, sort: String?): Cursor? =
		null

	override fun getType(uri: Uri): String? = null

	override fun insert(uri: Uri, values: ContentValues?): Uri? = null

	override fun delete(uri: Uri, selection: String?, args: Array<String>?) = 0

	override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<String>?) = 0
}

private fun shareType(mimeType: String) = when {
	mimeType.startsWith("image/") -> "image"
	mimeType.startsWith("video/") -> "video"
	mimeType.startsWith("audio/") -> "audio"
	else -> "file"
}

private fun contentType(mimeType: String) = when {
	"text/html" in mimeType || "application/xhtml+xml" in mimeType -> "website"
	mimeType.startsWith("image/") -> "image"
	mimeType.startsWith("video/") -> "video"
	mimeType.startsWith("audio/") -> "audio"
	mimeType.startsWith("text/") -> "text"
	else -> "file"
}

/** Text, and not a text file, which Expo would give as nothing. */
private fun isText(intent: Intent) = intent.action == Intent.ACTION_SEND && intent.type == "text/plain" &&
	(intent.hasExtra(Intent.EXTRA_TEXT) || !intent.hasExtra(Intent.EXTRA_STREAM))

private fun isUrl(text: String) = Patterns.WEB_URL.matcher(text).matches()

private fun Intent.streams(): List<Uri> = when (action) {
	Intent.ACTION_SEND -> listOfNotNull(parcelable<Uri>(Intent.EXTRA_STREAM))
	else -> parcelables<Uri>(Intent.EXTRA_STREAM).orEmpty()
}

private inline fun <reified T : Parcelable> Intent.parcelable(name: String): T? =
	if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
		getParcelableExtra(name, T::class.java)
	} else {
		@Suppress("DEPRECATION")
		getParcelableExtra(name)
	}

private inline fun <reified T : Parcelable> Intent.parcelables(name: String): List<T>? =
	if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
		getParcelableArrayListExtra(name, T::class.java)
	} else {
		@Suppress("DEPRECATION")
		getParcelableArrayListExtra(name)
	}

/** Expo's `getSharedPayloads`: what was shared, without reading it. */
internal fun payloads(context: Context, intent: Intent): List<Map<String, Any?>> {
	val type = intent.type ?: return emptyList()
	if (isText(intent)) {
		val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return emptyList()
		return listOf(mapOf("value" to text, "shareType" to if (isUrl(text)) "url" else "text", "mimeType" to type))
	}
	return intent.streams().map { uri ->
		val mimeType = context.contentResolver.getType(uri) ?: type
		mapOf("value" to uri.toString(), "shareType" to shareType(mimeType), "mimeType" to mimeType)
	}
}

/**
 * Expo's `getResolvedSharedPayloadsAsync`: a file is copied to the cache, where the app can read it
 * after the other app has taken its permission back, and a link is asked for what it leads to.
 */
internal fun resolvedPayloads(context: Context, intent: Intent): List<Map<String, Any?>> {
	val type = intent.type ?: return emptyList()
	val store = FileStore(context)
	store.removeStale()
	if (isText(intent)) {
		val text = intent.getStringExtra(Intent.EXTRA_TEXT) ?: return emptyList()
		if (isUrl(text)) return listOf(resolveUrl(text))
		return listOf(
			mapOf(
				"value" to text, "shareType" to "text", "mimeType" to type, "contentUri" to null,
				"contentType" to "text", "contentMimeType" to type, "originalName" to null, "contentSize" to null,
			),
		)
	}
	return intent.streams().map { resolveUri(context, store, it, type) }
}

private fun resolveUri(context: Context, store: FileStore, uri: Uri, type: String): Map<String, Any?> {
	val resolver = context.contentResolver
	var name: String? = null
	var size: Long? = null
	try {
		resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
			if (it.moveToFirst()) {
				name = it.getColumnIndex(OpenableColumns.DISPLAY_NAME).takeIf { i -> i >= 0 && !it.isNull(i) }
					?.let(it::getString)
				size = it.getColumnIndex(OpenableColumns.SIZE).takeIf { i -> i >= 0 && !it.isNull(i) }?.let(it::getLong)
			}
		}
	} catch (_: Exception) {
		// A `file:` address has no columns. Its name is the last part of it.
	}
	val fileName = safeName(name ?: uri.lastPathSegment.orEmpty())
	val mimeType = resolver.getType(uri) ?: type
	val file = store.newFile(fileName)
	try {
		val input = resolver.openInputStream(uri) ?: throw IllegalStateException("It gave nothing")
		input.use { from -> file.outputStream().use { from.copyTo(it) } }
	} catch (error: Exception) {
		file.parentFile?.deleteRecursively()
		throw ModuleError("ERR_SHARED_DATA", "Could not read the shared file $uri: ${error.message}", error)
	}
	return mapOf(
		"value" to uri.toString(), "shareType" to shareType(mimeType), "mimeType" to mimeType,
		"contentUri" to Uri.fromFile(file).toString(), "contentType" to contentType(mimeType),
		"contentSize" to (size ?: file.length()), "contentMimeType" to mimeType, "originalName" to fileName,
	)
}

private fun resolveUrl(text: String): Map<String, Any?> {
	try {
		// GET and not HEAD, which some servers do not send on to where the link leads.
		val connection = URL(text).openConnection() as HttpURLConnection
		connection.requestMethod = "GET"
		connection.instanceFollowRedirects = true
		connection.connectTimeout = 5000
		connection.readTimeout = 5000
		try {
			connection.connect()
			val final = connection.url
			val mimeType = connection.contentType ?: "text/plain"
			val disposition = connection.getHeaderField("Content-Disposition")
			val named = disposition?.let { Regex("filename\\*?=\"?([^\";]+)").find(it)?.groupValues?.get(1) }
			return mapOf(
				"value" to text, "shareType" to "url", "mimeType" to "text/plain",
				"contentUri" to final.toString(), "contentType" to contentType(mimeType),
				"contentSize" to connection.contentLengthLong.takeIf { it >= 0 }, "contentMimeType" to mimeType,
				"originalName" to (named ?: final.path.removeSuffix("/").substringAfterLast('/')),
			)
		} finally {
			// Only the headers are wanted.
			connection.disconnect()
		}
	} catch (error: Exception) {
		throw ModuleError("ERR_SHARED_DATA", "Could not resolve the shared link: ${error.message}", error)
	}
}

private fun safeName(name: String): String {
	val safe = name.replace('/', '_').replace('\\', '_').replace('\u0000', '_')
	return if (safe.isEmpty() || safe == "." || safe == "..") "unknown" else safe
}

/** The copies of shared files: one folder each, which go after a day. */
internal class FileStore(context: Context) {
	private val root = File(context.cacheDir, "sveltynx-sharing")

	fun newFile(name: String) = File(File(root, UUID.randomUUID().toString()).apply { mkdirs() }, name)

	fun removeStale() {
		val before = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
		root.listFiles()?.filter { it.lastModified() < before }?.forEach { it.deleteRecursively() }
	}

	fun removeAll() = root.deleteRecursively()
}
