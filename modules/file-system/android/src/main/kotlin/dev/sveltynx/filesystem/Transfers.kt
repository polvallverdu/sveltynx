package dev.sveltynx.filesystem

import android.content.Context
import android.os.SystemClock
import android.webkit.URLUtil
import dev.sveltynx.Args
import dev.sveltynx.Body
import dev.sveltynx.ModuleError
import dev.sveltynx.Options
import dev.sveltynx.SharedObject
import dev.sveltynx.answerHeaders
import dev.sveltynx.answerStream
import dev.sveltynx.fileOf
import dev.sveltynx.request
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.util.UUID
import org.json.JSONException
import org.json.JSONObject

/**
 * One download or upload, which JavaScript holds. It tells `progress` while JavaScript listens, and
 * stops when JavaScript lets it go.
 */
internal class Transfer : SharedObject() {
	@Volatile var isStopped = false
		private set
	@Volatile var keeps = false
		private set
	@Volatile var connection: HttpURLConnection? = null

	/** It may come before the transfer starts, which then does not. */
	fun stop(keep: Boolean) {
		keeps = keep
		isStopped = true
		connection?.disconnect()
	}

	// Closing a connection is not for the main thread.
	override fun onRelease() {
		if (!isStopped) Thread { stop(false) }.start()
	}
}

/** Downloads and uploads, each with its [Transfer]. */
internal class Transfers(private val context: Context) {
	private val folder = File(context.cacheDir, "sveltynx-downloads")
	private val places = Places(context)

	fun discard(resumeData: String) {
		Part.of(folder, resumeData)?.file?.delete()
	}

	/** Progress comes at most ten times a second, and once at the end. */
	private fun reporter(transfer: Transfer, total: Long): (Long) -> Unit {
		var last = 0L
		return { done ->
			val now = SystemClock.elapsedRealtime()
			if (done == total || now - last >= 100) {
				last = now
				tell(transfer, done, total)
			}
		}
	}

	private fun tell(transfer: Transfer, done: Long, total: Long) =
		transfer.emit("progress", mapOf("done" to done, "total" to total))

	private inline fun <Answer> run(transfer: Transfer, what: String, body: () -> Answer): Answer {
		try {
			return body()
		} catch (error: IOException) {
			if (transfer.isStopped) throw canceled()
			throw ModuleError(what, error.message ?: "The connection was lost", error)
		}
	}

	private fun canceled() = ModuleError("ERR_CANCELED", "The transfer was stopped")

	private fun headers(options: Options) = options.options("headers").let { headers ->
		headers.keys.associateWith { headers.string(it) }
	}

	fun download(transfer: Transfer, options: Options): Map<String, Any?> = run(transfer, "ERR_UNABLE_TO_DOWNLOAD") {
		val url = options.string("url")
		val to = options.string("to")
		val isFolder = options.boolean("isFolder")
		val overwrite = options.boolean("overwrite")
		val anyStatus = options.booleanOrNull("anyStatus") == true
		val place = fileOf(to).absoluteFile
		val parent = if (isFolder) place else place.parentFile
		if (parent?.isDirectory != true) {
			throw ModuleError("ERR_DESTINATION_DOES_NOT_EXIST", "The folder for the download is not there: $to")
		}
		if (!isFolder && place.isDirectory) throw ModuleError("ERR_INVALID_TYPE_FILE", "$to is a folder")
		if (!isFolder && place.exists() && !overwrite) throw places.taken(to)

		folder.mkdirs()
		val old = options.stringOrNull("resumeData")?.let { Part.of(folder, it) }
		val part = old ?: Part(folder, UUID.randomUUID().toString(), null)
		// Without a sign that it is still the same file, the end could be of another one.
		if (part.version == null) part.file.delete()
		val start = part.file.length()
		// A packed answer would not say how long it is.
		val headers = headers(options) + ("Accept-Encoding" to "identity") +
			if (start > 0) mapOf("Range" to "bytes=$start-", "If-Range" to part.version!!) else emptyMap()

		var isKept = false
		try {
			if (transfer.isStopped) throw IOException("Stopped")
			val answer = context.request(
				url, headers = headers, onOpen = { transfer.connection = it; if (transfer.isStopped) throw IOException("Stopped") },
			) { connection ->
				val status = connection.responseCode
				if (!anyStatus && status !in 200..299) {
					throw ModuleError("ERR_UNABLE_TO_DOWNLOAD", "The server answered $status for $url")
				}
				val found = connection.answerHeaders
				part.version = found["etag"]?.takeIf { !it.startsWith("W/") } ?: found["last-modified"]
				val goesOn = status == HttpURLConnection.HTTP_PARTIAL && start > 0
				var done = if (goesOn) start else 0
				val length = connection.contentLengthLong
				val total = if (length < 0) -1 else done + length
				val report = reporter(transfer, total)
				FileOutputStream(part.file, goesOn).use { output ->
					connection.answerStream?.use { input ->
						val buffer = ByteArray(1 shl 16)
						while (true) {
							if (transfer.isStopped) throw IOException("Stopped")
							val count = input.read(buffer)
							if (count < 0) break
							output.write(buffer, 0, count)
							done += count
							report(done)
						}
					}
				}
				if (total >= 0 && done != total) throw IOException("The connection was lost")
				if (total < 0) tell(transfer, done, done)
				mapOf(
					"name" to if (isFolder) nameOf(url, found) else place.name,
					"status" to status,
					"headers" to found,
					"resumeData" to null,
				)
			}
			val target = if (isFolder) File(place, answer["name"] as String) else place
			if (target.exists() && !overwrite) throw places.taken(target.path)
			places.put(part.file, target, to)
			answer
		} catch (error: IOException) {
			if (!transfer.isStopped || !transfer.keeps) throw error
			isKept = true
			mapOf("name" to null, "status" to 0, "headers" to emptyMap<String, String>(), "resumeData" to part.toString())
		} finally {
			if (!isKept) part.file.delete()
		}
	}

	/** Only a name: a server could ask for `../../databases`. */
	private fun nameOf(url: String, headers: Map<String, String>): String =
		URLUtil.guessFileName(url, headers["content-disposition"], headers["content-type"])
			.substringAfterLast('/').takeIf { it.isNotEmpty() && it != "." && it != ".." } ?: "download"

	fun upload(transfer: Transfer, options: Options): Map<String, Any?> = run(transfer, "ERR_UNABLE_TO_UPLOAD") {
		if (transfer.isStopped) throw canceled()
		val body = Body(context, parts(options.list("parts")))
		val report = reporter(transfer, body.size ?: -1)
		context.request(
			options.string("url"),
			options.string("method"),
			headers(options),
			body,
			onOpen = { transfer.connection = it; if (transfer.isStopped) throw IOException("Stopped") },
			onSent = { sent -> if (transfer.isStopped) throw IOException("Stopped"); report(sent) },
		) { connection ->
			mapOf(
				"status" to connection.responseCode,
				"headers" to connection.answerHeaders,
				"body" to connection.answerStream?.use { String(it.readBytes()) }.orEmpty(),
			)
		}
	}

	private fun parts(list: Args): List<Any> = List(list.size) { index ->
		when (val part = list[index]) {
			is Options -> Body.FileAt(part.string("file"))
			else -> (part as String).toByteArray()
		}
	}
}

/** What came of a download so far, and how the server marks the file it is of. */
private class Part(private val folder: File, private val name: String, var version: String?) {
	val file = File(folder, name)

	override fun toString() = JSONObject().put("name", name).putOpt("version", version).toString()

	companion object {
		fun of(folder: File, resumeData: String): Part? = try {
			val data = JSONObject(resumeData)
			val name = UUID.fromString(data.getString("name")).toString()
			Part(folder, name, data.optString("version").ifEmpty { null })
		} catch (_: JSONException) {
			null
		} catch (_: IllegalArgumentException) {
			null
		}
	}
}
