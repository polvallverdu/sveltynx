package dev.sveltynx

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.os.LocaleList
import android.util.Base64
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONArray
import org.json.JSONObject

/** Hands the app's files to other apps. All modules use this one, as two would clash. */
internal class SveltynxFiles : FileProvider()

/** The address under which another app can open a file that is in the app's own folders. */
fun Context.contentUri(file: File): Uri = try {
	FileProvider.getUriForFile(this, "$packageName.sveltynx.files", file)
} catch (error: IllegalArgumentException) {
	throw ModuleError("ERR_FILE_NOT_SHAREABLE", "$file is not in the app's own folders", error)
}

/** The file of a `file://` address. */
fun fileOf(uri: String): File {
	val parsed = Uri.parse(uri)
	val path = parsed.path
	if (parsed.scheme != ContentResolver.SCHEME_FILE || path.isNullOrEmpty()) {
		throw ModuleError("ERR_INVALID_FILE_URI", "This needs an address that starts with file://, and got $uri")
	}
	return File(path)
}

/** Reads a `file://` or a `content://` address. */
fun Context.openFile(uri: String): InputStream {
	val parsed = Uri.parse(uri)
	if (parsed.scheme != ContentResolver.SCHEME_CONTENT) return fileOf(uri).inputStream()
	return try {
		contentResolver.openInputStream(parsed)
	} catch (error: SecurityException) {
		throw IOException("The app may not read $uri any more", error)
	} ?: throw FileNotFoundException(uri)
}

/** Everything at an address that a page can name: of the web, a file, or a picture it imports. */
fun Context.bytesOf(address: String): ByteArray {
	val uri = currentAddress(address)
	return when {
		uri.startsWith("http") -> request(uri) { answer ->
			if (answer.responseCode != 200) throw IOException("The server answered ${answer.responseCode}")
			answer.inputStream.use(InputStream::readBytes)
		}
		// A small imported picture.
		uri.startsWith("data:") -> {
			val comma = uri.indexOf(',')
			if (!uri.substring(0, comma.coerceAtLeast(0)).endsWith(";base64")) throw IOException("It is not in base64")
			Base64.decode(uri.substring(comma + 1), Base64.DEFAULT)
		}
		// What came with the app.
		uri.startsWith(ASSETS) -> assets.open(uri.removePrefix(ASSETS)).use(InputStream::readBytes)
		else -> openFile(uri).use(InputStream::readBytes)
	}
}

/** Null if the app that has the file does not tell. */
private fun Context.sizeOf(uri: String): Long? {
	val parsed = Uri.parse(uri)
	if (parsed.scheme != ContentResolver.SCHEME_CONTENT) {
		val file = fileOf(uri)
		if (!file.isFile) throw FileNotFoundException("There is no file at $uri")
		return file.length()
	}
	return try {
		contentResolver.openAssetFileDescriptor(parsed, "r")?.use { it.length }?.takeIf { it >= 0 }
	} catch (_: FileNotFoundException) {
		null
	} catch (_: SecurityException) {
		null
	}
}

/** A request's body: texts, bytes, and the addresses of files, which are read while it is sent. */
class Body(private val context: Context, private val parts: List<Any>) {
	/** The address of a file. */
	class FileAt(val uri: String)

	internal val hasFiles = parts.any { it is FileAt }

	/** Null if a file of another app does not tell its own. */
	val size: Long? = parts.fold(0L as Long?) { sum, part ->
		val size = if (part is FileAt) context.sizeOf(part.uri) else (part as ByteArray).size.toLong()
		if (sum == null || size == null) null else sum + size
	}

	internal fun writeTo(output: OutputStream, onSent: (Long) -> Unit) {
		var sent = 0L
		val buffer = ByteArray(1 shl 16)
		for (part in parts) {
			val input = if (part is FileAt) context.openFile(part.uri) else (part as ByteArray).inputStream()
			input.use {
				while (true) {
					val count = it.read(buffer)
					if (count < 0) break
					output.write(buffer, 0, count)
					sent += count
					onSent(sent)
				}
			}
		}
	}

	companion object {
		/** What `fetch.ts` writes when a body has files. */
		internal fun of(context: Context, json: String) = Body(context, JSONArray(json).let { list ->
			List(list.length()) { index ->
				val part = list.get(index)
				if (part is JSONObject) FileAt(part.getString("file")) else (part as String).toByteArray()
			}
		})
	}
}

/** The languages of the settings, each wanted less than the one before: `de-DE,en-US;q=0.9`. */
private fun acceptLanguage(): String = LocaleList.getDefault().run {
	(0 until size()).joinToString(",") {
		val tag = get(it).toLanguageTag()
		if (it == 0) tag else "$tag;q=0.${maxOf(1, 10 - it)}"
	}
}

/**
 * Sends a request with the cookies of `fetch`, follows where it leads, and lets [read] have the
 * answer. [onOpen] gets each connection, so that another thread can end it with `disconnect`.
 */
fun <Answer> Context.request(
	address: String,
	method: String = "GET",
	headers: Map<String, String> = emptyMap(),
	body: Body? = null,
	onOpen: (HttpURLConnection) -> Unit = {},
	onSent: (Long) -> Unit = {},
	read: (HttpURLConnection) -> Answer,
): Answer {
	val http = Http.of(this)
	var url = URL(address)
	var verb = method
	var content = body
	var sent = headers
	// Followed here, because each step may set a cookie and the last one's address is needed.
	repeat(20) {
		val connection = url.openConnection() as HttpURLConnection
		try {
			onOpen(connection)
			connection.connectTimeout = 15_000
			connection.readTimeout = 60_000
			connection.instanceFollowRedirects = false
			connection.requestMethod = verb
			// As a browser and iOS do, so that a server can answer in the user's language.
			connection.setRequestProperty("accept-language", acceptLanguage())
			for ((name, value) in sent) connection.setRequestProperty(name, value)
			http.cookies(url.toURI())?.let { connection.setRequestProperty("cookie", it) }
			content?.takeIf { verb != "GET" && verb != "HEAD" && it.size != 0L }?.let {
				connection.doOutput = true
				// Otherwise all of it waits in the memory.
				if (it.hasFiles) {
					if (it.size == null) connection.setChunkedStreamingMode(0)
					else connection.setFixedLengthStreamingMode(it.size)
				}
				connection.outputStream.use { output -> it.writeTo(output, onSent) }
			}
			val status = connection.responseCode
			http.keepCookies(url.toURI(), connection.headerFields)
			val location = connection.getHeaderField("location")
			if (status !in 300..399 || status == 304 || location == null) return read(connection)
			val next = URL(url, location)
			// As in a browser, a token is only for the server it was sent to.
			if (next.host != url.host || next.port != url.port || next.protocol != url.protocol) {
				sent = sent.filterKeys { !it.equals("authorization", ignoreCase = true) }
			}
			url = next
			if (status == 303 || (status < 303 && verb == "POST")) {
				verb = "GET"
				content = null
			}
		} finally {
			connection.disconnect()
		}
	}
	throw IOException("Too many redirects")
}

/** The headers of an answer, with small letters. */
val HttpURLConnection.answerHeaders: Map<String, String>
	get() = buildMap {
		for ((name, values) in headerFields) if (name != null) put(name.lowercase(), values.joinToString(", "))
	}

/** The body of an answer, whether it is good or not. */
val HttpURLConnection.answerStream: InputStream?
	get() = if (responseCode >= 400) errorStream else inputStream
