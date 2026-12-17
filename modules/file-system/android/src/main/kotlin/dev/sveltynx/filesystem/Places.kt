package dev.sveltynx.filesystem

import android.content.Context
import android.net.Uri
import android.os.Build
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import dev.sveltynx.ModuleError
import dev.sveltynx.currentAddress
import dev.sveltynx.fileOf
import dev.sveltynx.openFile
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.attribute.BasicFileAttributes
import java.util.UUID

/** What is at an address: a file of the app, one of another app, or one that came in the APK. */
internal class Places(private val context: Context) {
	private fun isContent(uri: String) = uri.startsWith("content:")
	private fun isAsset(uri: String) = uri.startsWith("asset:")
	private fun assetPath(uri: String) = Uri.parse(uri).path.orEmpty().trim('/')

	fun stat(uri: String, deep: Boolean): Map<String, Any?> = when {
		isContent(uri) -> statContent(uri)
		isAsset(uri) -> currentAddress(uri).let { if (it == uri) statAsset(uri) else stat(it, deep) }
		else -> {
			val file = fileOf(uri)
			val size = when {
				!file.exists() -> null
				file.isFile -> file.length()
				deep -> file.walkBottomUp().filter { it.isFile }.sumOf { it.length() }
				else -> null
			}
			stat(
				exists = file.exists(),
				isDirectory = file.isDirectory,
				size = size,
				modified = if (file.exists()) file.lastModified() else null,
				created = if (file.exists()) created(file) else null,
				type = typeOf(file.name),
			)
		}
	}

	private fun stat(
		exists: Boolean, isDirectory: Boolean = false, size: Long? = null, modified: Long? = null,
		created: Long? = null, type: String? = null, name: String? = null,
	) = mapOf(
		"exists" to exists,
		"isDirectory" to isDirectory,
		"size" to size,
		"modificationTime" to modified,
		"creationTime" to created,
		"type" to type,
		"name" to name,
	)

	private fun created(file: File): Long? = if (Build.VERSION.SDK_INT < 26) null else try {
		Files.readAttributes(file.toPath(), BasicFileAttributes::class.java).creationTime().toMillis()
	} catch (_: IOException) {
		null
	}

	private fun typeOf(name: String): String? =
		MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())

	private fun statContent(uri: String): Map<String, Any?> {
		val parsed = Uri.parse(uri)
		val resolver = context.contentResolver
		return try {
			resolver.query(parsed, null, null, null, null)?.use { row ->
				if (!row.moveToFirst()) return@use null
				fun column(name: String) = row.getColumnIndex(name).takeIf { it >= 0 && !row.isNull(it) }
				stat(
					exists = true,
					size = column(OpenableColumns.SIZE)?.let(row::getLong),
					modified = column(DocumentsContract.Document.COLUMN_LAST_MODIFIED)?.let(row::getLong),
					type = resolver.getType(parsed),
					name = column(OpenableColumns.DISPLAY_NAME)?.let(row::getString),
				)
			} ?: stat(exists = false)
		} catch (_: SecurityException) {
			stat(exists = false)
		} catch (_: IllegalArgumentException) {
			// The other app has nothing under this address any more.
			stat(exists = false)
		}
	}

	private fun statAsset(uri: String): Map<String, Any?> {
		val path = assetPath(uri)
		try {
			return context.assets.open(path).use { input ->
				stat(exists = true, size = input.available().toLong(), type = typeOf(path))
			}
		} catch (_: IOException) {
			val isFolder = path.isEmpty() || !context.assets.list(path).isNullOrEmpty()
			return stat(exists = isFolder, isDirectory = isFolder)
		}
	}

	fun list(uri: String): List<Map<String, Any?>> {
		if (isAsset(uri)) {
			val path = assetPath(uri)
			return context.assets.list(path).orEmpty().map { name ->
				val child = if (path.isEmpty()) name else "$path/$name"
				mapOf("name" to name, "isDirectory" to !context.assets.list(child).isNullOrEmpty())
			}
		}
		val folder = fileOf(uri)
		if (folder.isFile) throw ModuleError("ERR_INVALID_TYPE_FOLDER", "$uri is a file")
		val found = folder.listFiles() ?: throw missing(uri)
		return found.sorted().map { mapOf("name" to it.name, "isDirectory" to it.isDirectory) }
	}

	fun createFile(uri: String, intermediates: Boolean, overwrite: Boolean) {
		val file = fileOf(uri)
		if (file.isDirectory) throw ModuleError("ERR_INVALID_TYPE_FILE", "There is a folder at $uri")
		if (file.exists() && !overwrite) throw cannotCreate(uri, "it is there already")
		makeParent(file, uri, intermediates)
		file.writeBytes(ByteArray(0))
	}

	fun createDirectory(uri: String, intermediates: Boolean, overwrite: Boolean, idempotent: Boolean) {
		val folder = fileOf(uri)
		if (folder.isDirectory && idempotent) return
		if (folder.exists()) {
			if (!overwrite) throw cannotCreate(uri, "it is there already")
			delete(uri)
		}
		makeParent(folder, uri, intermediates)
		if (!folder.mkdir() && !folder.isDirectory) throw cannotCreate(uri, "Android refused")
	}

	private fun makeParent(file: File, uri: String, intermediates: Boolean) {
		val parent = file.absoluteFile.parentFile ?: return
		if (parent.isDirectory) return
		if (!intermediates) throw cannotCreate(uri, "its folder is not there. With `intermediates` it would be made too")
		if (!parent.mkdirs() && !parent.isDirectory) throw cannotCreate(uri, "its folder could not be made")
	}

	fun delete(uri: String) {
		val isGone = when {
			isContent(uri) -> Uri.parse(uri).let {
				if (DocumentsContract.isDocumentUri(context, it)) DocumentsContract.deleteDocument(context.contentResolver, it)
				else context.contentResolver.delete(it, null, null) > 0
			}
			isAsset(uri) -> throw ModuleError("ERR_UNABLE_TO_DELETE", "What came with the app cannot be deleted")
			else -> {
				val file = fileOf(uri)
				if (!file.exists()) throw ModuleError("ERR_UNABLE_TO_DELETE", "There is nothing at $uri")
				file.deleteRecursively()
			}
		}
		if (!isGone) throw ModuleError("ERR_UNABLE_TO_DELETE", "Android did not delete $uri")
	}

	fun open(address: String): InputStream = try {
		val uri = currentAddress(address)
		if (isAsset(uri)) context.assets.open(assetPath(uri)) else {
			if (!isContent(uri) && fileOf(uri).isDirectory) throw ModuleError("ERR_INVALID_TYPE_FILE", "$uri is a folder")
			context.openFile(uri)
		}
	} catch (_: FileNotFoundException) {
		throw missing(address)
	}

	fun read(uri: String, position: Long, length: Long?): ByteArray = open(uri).use { input ->
		if (position == 0L && length == null) return input.readBytes()
		var left = position
		while (left > 0) {
			val skipped = input.skip(left)
			if (skipped <= 0) return ByteArray(0)
			left -= skipped
		}
		val bytes = ByteArray((length ?: Long.MAX_VALUE).coerceAtMost(input.available().toLong()).toInt())
		var filled = 0
		while (filled < bytes.size) {
			val count = input.read(bytes, filled, bytes.size - filled)
			if (count < 0) break
			filled += count
		}
		bytes.copyOf(filled)
	}

	fun write(uri: String, bytes: ByteArray, append: Boolean) {
		if (isContent(uri)) {
			val output = context.contentResolver.openOutputStream(Uri.parse(uri), if (append) "wa" else "wt")
				?: throw missing(uri)
			output.use { it.write(bytes) }
			return
		}
		val file = fileOf(uri)
		if (file.isDirectory) throw ModuleError("ERR_INVALID_TYPE_FILE", "$uri is a folder")
		if (file.absoluteFile.parentFile?.isDirectory == false) {
			throw ModuleError("ERR_UNABLE_TO_WRITE", "The folder of $uri is not there")
		}
		if (append) file.appendBytes(bytes) else file.writeBytes(bytes)
	}

	/** Copies or moves to an address that says the new name too. What fails leaves what was there. */
	fun place(from: String, to: String, overwrite: Boolean, isMove: Boolean) {
		val target = fileOf(to).absoluteFile
		val source = if (isContent(from) || isAsset(from)) null else fileOf(from).absoluteFile
		if (source != null) {
			if (!source.exists()) throw missing(from)
			if (source == target && (isMove || overwrite)) return
			if (target.path.startsWith("${source.path}/")) {
				throw ModuleError("ERR_SOURCE_CONTAINS_DESTINATION", "A folder cannot go into itself")
			}
			if (source.path.startsWith("${target.path}/")) {
				throw ModuleError("ERR_DESTINATION_CONTAINS_SOURCE", "This would write over the folder that $from is in")
			}
		}
		if (target.exists() && !overwrite) throw taken(to)
		if (target.parentFile?.isDirectory == false) {
			throw ModuleError("ERR_DESTINATION_DOES_NOT_EXIST", "The folder for $to is not there")
		}
		if (isMove && source != null && !target.exists() && source.renameTo(target)) return

		val fresh = File(target.parentFile, ".${UUID.randomUUID()}.part")
		try {
			if (source != null) source.copyRecursively(fresh)
			else open(from).use { input -> fresh.outputStream().use(input::copyTo) }
			put(fresh, target, to)
		} finally {
			fresh.deleteRecursively()
		}
		if (isMove) delete(from)
	}

	/** Gives a finished file its place, over what is there. */
	fun put(fresh: File, target: File, uri: String) {
		if (target.isDirectory || (target.exists() && fresh.isDirectory)) target.deleteRecursively()
		if (fresh.renameTo(target)) return
		// The two are on different disks.
		if (!fresh.copyRecursively(target, overwrite = true)) throw IOException("$uri could not be written")
		fresh.deleteRecursively()
	}

	fun taken(uri: String) = ModuleError("ERR_DESTINATION_ALREADY_EXISTS", "There is something at $uri already")

	private fun missing(uri: String) = ModuleError("ERR_FILE_NOT_FOUND", "There is nothing at $uri")
	private fun cannotCreate(uri: String, why: String) =
		ModuleError("ERR_UNABLE_TO_CREATE", "$uri could not be made: $why")
}
